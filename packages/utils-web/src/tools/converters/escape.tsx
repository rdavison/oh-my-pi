import { Eraser } from "lucide-react";
import { useMemo } from "react";
import { Button, CodeArea, CopyButton, ErrorBox, Segmented } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

type Format = "json" | "html" | "url";
type Mode = "escape" | "unescape";

interface EscapeState {
	input: string;
	format: Format;
	mode: Mode;
}

const INITIAL: EscapeState = { input: "", format: "json", mode: "escape" };

const NAMED_ENTITIES: Record<string, string> = {
	amp: "&",
	lt: "<",
	gt: ">",
	quot: '"',
	apos: "'",
	nbsp: "\u00a0",
	copy: "©",
	reg: "®",
	trade: "™",
	hellip: "…",
	mdash: "—",
	ndash: "–",
	laquo: "«",
	raquo: "»",
	ldquo: "“",
	rdquo: "”",
	lsquo: "‘",
	rsquo: "’",
	times: "×",
	divide: "÷",
	euro: "€",
	pound: "£",
	yen: "¥",
	cent: "¢",
	sect: "§",
	deg: "°",
	plusmn: "±",
	frac12: "½",
	frac14: "¼",
	frac34: "¾",
	sup2: "²",
	sup3: "³",
	micro: "µ",
	para: "¶",
	middot: "·",
	bull: "•",
	dagger: "†",
	permil: "‰",
	larr: "←",
	rarr: "→",
	uarr: "↑",
	darr: "↓",
	harr: "↔",
	hearts: "♥",
	check: "✓",
};

const ENTITY_FOR_CHAR = new Map<string, string>();
for (const [name, char] of Object.entries(NAMED_ENTITIES)) ENTITY_FOR_CHAR.set(char, name);

function escapeHtml(input: string): string {
	let output = "";
	for (const char of input) {
		const code = char.codePointAt(0) ?? 0;
		if (char === "&") {
			output += "&amp;";
		} else if (char === "<") {
			output += "&lt;";
		} else if (char === ">") {
			output += "&gt;";
		} else if (char === '"') {
			output += "&quot;";
		} else if (char === "'") {
			output += "&#39;";
		} else if (code > 0x7e) {
			const named = ENTITY_FOR_CHAR.get(char);
			output += named ? `&${named};` : `&#x${code.toString(16).toUpperCase()};`;
		} else if (code < 0x20 && char !== "\n" && char !== "\r" && char !== "\t") {
			output += `&#x${code.toString(16).toUpperCase()};`;
		} else {
			output += char;
		}
	}
	return output;
}

function unescapeHtml(input: string): string {
	return input.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g, (match: string, body: string) => {
		if (body.startsWith("#")) {
			const hex = body.charAt(1).toLowerCase() === "x";
			const digits = hex ? body.slice(2) : body.slice(1);
			const code = Number.parseInt(digits, hex ? 16 : 10);
			if (!Number.isFinite(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
				throw new Error(`Invalid numeric character reference: ${match}`);
			}
			return String.fromCodePoint(code);
		}
		return NAMED_ENTITIES[body] ?? NAMED_ENTITIES[body.toLowerCase()] ?? match;
	});
}

function transform(input: string, format: Format, mode: Mode): string {
	if (mode === "escape") {
		if (format === "json") return JSON.stringify(input).slice(1, -1);
		if (format === "html") return escapeHtml(input);
		return encodeURIComponent(input);
	}
	if (format === "json") {
		const trimmed = input.trim();
		const literal = trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"') ? trimmed : `"${input}"`;
		let value: unknown;
		try {
			value = JSON.parse(literal);
		} catch (cause) {
			throw new Error(`Invalid JSON escape sequence: ${cause instanceof Error ? cause.message : String(cause)}`);
		}
		if (typeof value !== "string") throw new Error("The JSON input does not decode to a string.");
		return value;
	}
	if (format === "html") return unescapeHtml(input);
	try {
		return decodeURIComponent(input);
	} catch {
		throw new Error("Input contains an invalid percent-encoding sequence (for example a lone % or %ZZ).");
	}
}

export default function StringEscape({ id }: ToolProps) {
	const [state, setState] = useShareState<EscapeState>(id, INITIAL);

	const result = useMemo(() => {
		if (!state.input) return { output: "", error: null };
		try {
			return { output: transform(state.input, state.format, state.mode), error: null };
		} catch (cause) {
			return { output: "", error: cause instanceof Error ? cause.message : String(cause) };
		}
	}, [state.input, state.format, state.mode]);

	const formatLabel =
		state.format === "json" ? "JSON string" : state.format === "html" ? "HTML entities" : "URL encoding";

	return (
		<>
			<div className="tool-actions">
				<Segmented
					value={state.mode}
					onChange={mode => setState({ ...state, mode })}
					options={[
						{ value: "escape", label: "Escape" },
						{ value: "unescape", label: "Unescape" },
					]}
					label="Mode"
				/>
				<Segmented
					value={state.format}
					onChange={format => setState({ ...state, format })}
					options={[
						{ value: "json", label: "JSON" },
						{ value: "html", label: "HTML" },
						{ value: "url", label: "URL" },
					]}
					label="Format"
				/>
				<CopyButton value={result.output} />
				<Button variant="ghost" onClick={() => setState({ ...state, input: "" })}>
					<Eraser />
					Clear
				</Button>
			</div>

			<div className="split">
				<div className="editor" style={{ minHeight: 330 }}>
					<div className="status-bar">
						<span>{state.mode === "escape" ? "Raw" : "Escaped"}</span>
						<span>{state.input.length} chars</span>
					</div>
					<CodeArea
						value={state.input}
						onChange={input => setState({ ...state, input })}
						placeholder={state.mode === "escape" ? 'He said "hello" & left👋' : 'He said \\"hello\\" &amp; left'}
						minHeight={290}
						wrap
						ariaLabel="String input"
					/>
				</div>
				<div className="editor" style={{ minHeight: 330 }}>
					<div className="status-bar">
						<span>{formatLabel}</span>
						<span>{result.output ? `${result.output.length} chars` : "—"}</span>
					</div>
					<CodeArea
						value={result.output}
						onChange={() => undefined}
						placeholder="Result appears here"
						minHeight={290}
						wrap
						readOnly
						ariaLabel="Escaped output"
					/>
				</div>
			</div>

			{result.error && <ErrorBox>{result.error}</ErrorBox>}
		</>
	);
}
