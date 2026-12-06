import { Eraser } from "lucide-react";
import { useMemo } from "react";
import { Button, CodeArea, CopyButton, ErrorBox, Field, Segmented, Toggle } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

type DeclarationStyle = "interface" | "type";

interface JsonToTsState {
	input: string;
	rootName: string;
	style: DeclarationStyle;
	exported: boolean;
}

const INITIAL: JsonToTsState = { input: "", rootName: "Root", style: "interface", exported: true };

const PLACEHOLDER = `{
  "id": 1,
  "name": "Ada",
  "active": true,
  "tags": ["admin", "beta"],
  "profile": { "email": "ada@example.com", "age": 36 },
  "posts": [{ "title": "Hello", "likes": 3, "meta": null }]
}`;

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

interface Declaration {
	name: string;
	body: string;
}

function words(value: string): string[] {
	return value
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
		.split(/[^A-Za-z0-9]+/)
		.filter(Boolean);
}

function pascal(value: string): string {
	const joined = words(value)
		.map(part => part.charAt(0).toUpperCase() + part.slice(1))
		.join("");
	return joined || "Item";
}

function typeName(value: string): string {
	const name = pascal(value);
	return /^[0-9]/.test(name) ? `_${name}` : name;
}

function singular(value: string): string {
	if (/(?:ss|us|is)$/i.test(value)) return value;
	if (/ies$/i.test(value)) return `${value.slice(0, -3)}y`;
	if (/ses$/i.test(value)) return value.slice(0, -2);
	if (/s$/i.test(value) && value.length > 1) return value.slice(0, -1);
	return value;
}

function propertyKey(key: string): string {
	return IDENTIFIER.test(key) ? key : JSON.stringify(key);
}

function describeError(cause: unknown, input: string): string {
	const message = cause instanceof Error ? cause.message : String(cause);
	const match = /position (\d+)/.exec(message);
	if (!match) return message;
	const position = Number(match[1]);
	const before = input.slice(0, position);
	const line = before.split("\n").length;
	const column = position - before.lastIndexOf("\n");
	return `${message} (line ${line}, column ${column})`;
}

function shapeOf(value: unknown): string {
	if (value === null) return "null";
	if (Array.isArray(value)) return `[${value.map(shapeOf).join(",")}]`;
	if (typeof value === "object") {
		const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
		return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${shapeOf(child)}`).join(",")}}`;
	}
	return typeof value;
}

function generateTypeScript(root: unknown, requestedRoot: string, style: DeclarationStyle, exported: boolean): string {
	const rootName = typeName(requestedRoot.trim() || "Root");
	const declarations: Declaration[] = [];
	const used = new Set<string>([rootName]);
	const byShape = new Map<string, string>();

	const allocate = (base: string): string => {
		let name = base;
		let suffix = 2;
		while (used.has(name)) {
			name = `${base}${suffix}`;
			suffix += 1;
		}
		used.add(name);
		return name;
	};

	const objectType = (value: Record<string, unknown>, suggested: string, forcedName?: string): string => {
		const shape = shapeOf(value);
		const existing = byShape.get(shape);
		if (existing && !forcedName) return existing;
		const name = forcedName ?? allocate(typeName(suggested));
		byShape.set(shape, name);
		const declaration: Declaration = { name, body: "" };
		declarations.push(declaration);
		const fields = Object.entries(value).map(([key, child]) => {
			const childName = singular(typeName(key));
			return `  ${propertyKey(key)}: ${typeOf(child, childName)};`;
		});
		declaration.body = fields.length ? `\n${fields.join("\n")}\n` : "";
		return name;
	};

	const typeOf = (value: unknown, suggested: string): string => {
		if (value === null) return "null";
		if (Array.isArray(value)) {
			if (value.length === 0) return "unknown[]";
			const seen = new Set<string>();
			const elementTypes: string[] = [];
			for (const item of value) {
				const element = typeOf(item, singular(suggested));
				if (!seen.has(element)) {
					seen.add(element);
					elementTypes.push(element);
				}
			}
			const union = elementTypes.join(" | ");
			return elementTypes.length > 1 ? `(${union})[]` : `${union}[]`;
		}
		switch (typeof value) {
			case "string":
				return "string";
			case "number":
				return "number";
			case "boolean":
				return "boolean";
			case "undefined":
				return "undefined";
			case "bigint":
				return "bigint";
			case "object":
				return objectType(value as Record<string, unknown>, suggested);
			default:
				return "unknown";
		}
	};

	const rootIsObject = root !== null && typeof root === "object" && !Array.isArray(root);
	const prefix = exported ? "export " : "";
	const blocks: string[] = [];
	if (rootIsObject) {
		objectType(root as Record<string, unknown>, rootName, rootName);
	} else {
		const singularRoot = singular(rootName);
		const rootType = typeOf(root, singularRoot === rootName ? `${rootName}Item` : singularRoot);
		blocks.push(`${prefix}type ${rootName} = ${rootType};`);
	}
	for (const declaration of declarations) {
		blocks.push(
			style === "interface"
				? `${prefix}interface ${declaration.name} {${declaration.body}}`
				: `${prefix}type ${declaration.name} = {${declaration.body}};`,
		);
	}
	return `${blocks.join("\n\n")}\n`;
}

export default function JsonToTypeScript({ id }: ToolProps) {
	const [state, setState] = useShareState<JsonToTsState>(id, INITIAL);

	const result = useMemo(() => {
		if (!state.input.trim()) return { code: "", error: null };
		try {
			const value: unknown = JSON.parse(state.input);
			return {
				code: generateTypeScript(value, state.rootName, state.style, state.exported),
				error: null,
			};
		} catch (cause) {
			return { code: "", error: describeError(cause, state.input) };
		}
	}, [state.input, state.rootName, state.style, state.exported]);

	return (
		<>
			<div className="tool-actions">
				<CopyButton value={result.code} label="Copy code" />
				<Button variant="ghost" onClick={() => setState({ ...state, input: "" })}>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				<Field label="Root name">
					<input
						className="input"
						value={state.rootName}
						onChange={event => setState({ ...state, rootName: event.target.value })}
						placeholder="Root"
						aria-label="Root type name"
						style={{ width: 150 }}
					/>
				</Field>
				<Field label="Declaration">
					<Segmented
						value={state.style}
						onChange={style => setState({ ...state, style })}
						options={[
							{ value: "interface", label: "Interface" },
							{ value: "type", label: "Type" },
						]}
						label="Declaration style"
					/>
				</Field>
				<Toggle checked={state.exported} onChange={exported => setState({ ...state, exported })} label="Export" />
			</div>

			<div className="split">
				<div className="editor" style={{ minHeight: 500 }}>
					<div className="status-bar">
						<span>application/json</span>
						<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
							{result.code && (
								<span className="status-ok">
									<span className="dot" />
									Valid
								</span>
							)}
							{result.error && <span className="status-err">Invalid</span>}
							<span>{state.input.length} chars</span>
						</span>
					</div>
					<CodeArea
						value={state.input}
						onChange={input => setState({ ...state, input })}
						placeholder={PLACEHOLDER}
						minHeight={460}
						wrap
						ariaLabel="JSON input"
					/>
				</div>
				<div className="editor" style={{ minHeight: 500 }}>
					<div className="status-bar">
						<span>TypeScript</span>
						<span>{result.code ? `${result.code.split("\n").length - 1} lines` : "—"}</span>
					</div>
					<CodeArea
						value={result.code}
						onChange={() => undefined}
						placeholder="Generated interfaces appear here"
						minHeight={460}
						readOnly
						ariaLabel="Generated TypeScript"
					/>
				</div>
			</div>

			{result.error && <ErrorBox>{result.error}</ErrorBox>}
			{!state.input.trim() && (
				<p className="hint">
					Paste a JSON sample to generate interfaces for nested objects, arrays, and nullable values.
				</p>
			)}
		</>
	);
}
