import { Braces, Eraser, Minimize2, Play, WrapText } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { CodeArea, CopyButton, Button, ErrorBox, Field, Segmented, Toggle } from "../../components/ui";
import type { ToolProps } from "../types";
import { useShareState } from "../../lib/share";

type Indent = "2" | "4" | "tab";

interface JsonState {
	input: string;
	indent: Indent;
	sortKeys: boolean;
	wrap: boolean;
}

const INITIAL: JsonState = { input: "", indent: "2", sortKeys: false, wrap: false };

const PLACEHOLDER = `{
  "name": "Ahh Utils",
  "tools": 35,
  "categories": ["formatters", "converters", "generators"],
  "local": { "dashboard": "127.0.0.1:18803", "running": true }
}`;

function sortValue(value: unknown): unknown {
	if (Array.isArray(value)) return value.map(sortValue);
	if (value && typeof value === "object") {
		return Object.fromEntries(
			Object.entries(value as Record<string, unknown>)
				.sort(([a], [b]) => a.localeCompare(b))
				.map(([key, child]) => [key, sortValue(child)]),
		);
	}
	return value;
}

function indentUnit(indent: Indent): string | number {
	return indent === "tab" ? "\t" : Number(indent);
}

function describeError(error: unknown, input: string): string {
	const message = error instanceof Error ? error.message : String(error);
	const match = /position (\d+)/.exec(message);
	if (!match) return message;
	const position = Number(match[1]);
	const before = input.slice(0, position);
	const line = before.split("\n").length;
	const column = position - before.lastIndexOf("\n");
	return `${message} (line ${line}, column ${column})`;
}

export default function JsonFormatter({ id }: ToolProps) {
	const [state, setState] = useShareState<JsonState>(id, INITIAL);
	const [error, setError] = useState<string | null>(null);
	const [valid, setValid] = useState<boolean | null>(null);

	useEffect(() => {
		if (!state.input.trim()) {
			setError(null);
			setValid(null);
			return;
		}
		const timer = setTimeout(() => {
			try {
				JSON.parse(state.input);
				setValid(true);
				setError(null);
			} catch (cause) {
				setValid(false);
				setError(describeError(cause, state.input));
			}
		}, 250);
		return () => clearTimeout(timer);
	}, [state.input]);

	const parsed = useMemo(() => {
		if (!state.input.trim()) return { ok: false as const };
		try {
			return { ok: true as const, value: JSON.parse(state.input) as unknown };
		} catch {
			return { ok: false as const };
		}
	}, [state.input]);

	const transform = (minify: boolean) => {
		try {
			const value = JSON.parse(state.input);
			const prepared = state.sortKeys ? sortValue(value) : value;
			const output = minify ? JSON.stringify(prepared) : JSON.stringify(prepared, null, indentUnit(state.indent));
			setState({ ...state, input: output });
			setValid(true);
			setError(null);
		} catch (cause) {
			setValid(false);
			setError(describeError(cause, state.input));
		}
	};

	return (
		<>
			<div className="tool-actions">
				<Button variant="primary" onClick={() => transform(false)} disabled={!state.input.trim()}>
					<Play />
					Format
				</Button>
				<Button onClick={() => transform(true)} disabled={!state.input.trim()}>
					<Minimize2 />
					Minify
				</Button>
				<CopyButton value={state.input} />
				<Button variant="ghost" onClick={() => setState({ ...state, input: "" })}>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				<Field label="Indent">
					<Segmented
						value={state.indent}
						onChange={indent => setState({ ...state, indent })}
						options={[
							{ value: "2", label: "2" },
							{ value: "4", label: "4" },
							{ value: "tab", label: "Tab" },
						]}
						label="Indent"
					/>
				</Field>
				<Toggle
					checked={state.sortKeys}
					onChange={sortKeys => setState({ ...state, sortKeys })}
					label="Sort keys"
				/>
			</div>

			<div className="editor" style={{ minHeight: 460 }}>
				<div className="status-bar">
					<span>application/json</span>
					<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
						{valid === true && (
							<span className="status-ok">
								<span className="dot" />
								Valid
							</span>
						)}
						{valid === false && <span className="status-err">Invalid</span>}
						{state.input && <span>{new TextEncoder().encode(state.input).length} bytes</span>}
						<button
							type="button"
							className="icon-btn"
							aria-pressed={state.wrap}
							title="Toggle word wrap"
							onClick={() => setState({ ...state, wrap: !state.wrap })}
						>
							<WrapText />
						</button>
					</span>
				</div>
				<CodeArea
					value={state.input}
					onChange={input => setState({ ...state, input })}
					placeholder={PLACEHOLDER}
					minHeight={420}
					wrap={state.wrap}
					ariaLabel="JSON input"
				/>
			</div>

			{error && <ErrorBox>{error}</ErrorBox>}
			{parsed.ok && (
				<div className="hint" style={{ display: "flex", gap: 6, alignItems: "center" }}>
					<Braces size={13} />
					Root type: {Array.isArray(parsed.value) ? "array" : parsed.value === null ? "null" : typeof parsed.value}
				</div>
			)}
		</>
	);
}
