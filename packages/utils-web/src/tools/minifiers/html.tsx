import { Download, Eraser, Minimize2, WrapText } from "lucide-react";
import { Button, CodeArea, CopyButton, Stat, Toggle } from "../../components/ui";
import { byteLength, downloadText, formatBytes, percentSaved } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface HtmlState {
	input: string;
	output: string;
	removeComments: boolean;
	collapseWhitespace: boolean;
	wrap: boolean;
}

const INITIAL: HtmlState = {
	input: "",
	output: "",
	removeComments: true,
	collapseWhitespace: true,
	wrap: false,
};

const PLACEHOLDER = `<!-- Page shell -->
<!doctype html>
<html>
  <head>
    <title>Ahh Utils</title>
    <style>
      body { margin: 0; }
    </style>
  </head>
  <body>
    <main>
      <h1>Hello</h1>
      <pre>
  keep   this
      </pre>
    </main>
  </body>
</html>`;

const RAW_TEXT_TAGS: Record<string, true> = { pre: true, textarea: true, script: true, style: true };

function findTagEnd(source: string, start: number): number {
	let quote = "";
	for (let index = start + 1; index < source.length; index += 1) {
		const char = source[index];
		if (quote) {
			if (char === quote) quote = "";
			continue;
		}
		if (char === '"' || char === "'") {
			quote = char;
			continue;
		}
		if (char === ">") return index + 1;
	}
	return source.length;
}

function findClosingTag(source: string, start: number, name: string): number {
	const lower = source.toLowerCase();
	const needle = `</${name}`;
	let index = lower.indexOf(needle, start);
	while (index !== -1) {
		const next = lower[index + needle.length];
		if (next === undefined || next === ">" || /\s/.test(next)) return index;
		index = lower.indexOf(needle, index + 1);
	}
	return -1;
}

function minifyHtml(source: string, removeComments: boolean, collapseWhitespace: boolean): string {
	if (!removeComments && !collapseWhitespace) return source;
	let output = "";
	let index = 0;
	while (index < source.length) {
		if (source.startsWith("<!--", index)) {
			const end = source.indexOf("-->", index + 4);
			const stop = end === -1 ? source.length : end + 3;
			const body = source.slice(index + 4, end === -1 ? source.length : end).trim();
			const conditional = body.startsWith("[if") || body.startsWith("<![endif");
			if (!removeComments || conditional) output += source.slice(index, stop);
			index = stop;
			continue;
		}
		if (source[index] === "<") {
			const end = findTagEnd(source, index);
			const tag = source.slice(index, end);
			output += tag;
			index = end;
			const match = /^<\s*([a-zA-Z][\w:-]*)/.exec(tag);
			const name = match?.[1]?.toLowerCase();
			if (name && !tag.startsWith("</") && !tag.endsWith("/>") && RAW_TEXT_TAGS[name]) {
				const close = findClosingTag(source, index, name);
				const stop = close === -1 ? source.length : close;
				output += source.slice(index, stop);
				index = stop;
			}
			continue;
		}
		const nextTag = source.indexOf("<", index);
		const stop = nextTag === -1 ? source.length : nextTag;
		const text = source.slice(index, stop);
		if (collapseWhitespace) {
			output += /\S/.test(text) ? text.replace(/\s+/g, " ") : "";
		} else {
			output += text;
		}
		index = stop;
	}
	return output;
}

export default function HtmlMinifier({ id }: ToolProps) {
	const [state, setState] = useShareState<HtmlState>(id, INITIAL);

	const runMinify = () => {
		setState({
			...state,
			output: minifyHtml(state.input, state.removeComments, state.collapseWhitespace),
		});
	};

	const clear = () => {
		setState({ ...INITIAL, wrap: state.wrap });
	};

	const before = byteLength(state.input);
	const after = byteLength(state.output);

	return (
		<>
			<div className="tool-actions">
				<Button variant="primary" onClick={runMinify} disabled={!state.input.trim()}>
					<Minimize2 />
					Minify
				</Button>
				<CopyButton value={state.output} />
				<Button onClick={() => downloadText("minified.html", state.output, "text/html")} disabled={!state.output}>
					<Download />
					Download
				</Button>
				<Button variant="ghost" onClick={clear}>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				<Toggle
					checked={state.removeComments}
					onChange={removeComments => setState({ ...state, removeComments, output: "" })}
					label="Remove comments"
				/>
				<Toggle
					checked={state.collapseWhitespace}
					onChange={collapseWhitespace => setState({ ...state, collapseWhitespace, output: "" })}
					label="Collapse whitespace"
				/>
			</div>

			<div className="editor" style={{ minHeight: 420 }}>
				<div className="status-bar">
					<span>text/html</span>
					<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
						{state.input && <span>{before} bytes</span>}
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
					onChange={input => setState({ ...state, input, output: "" })}
					placeholder={PLACEHOLDER}
					minHeight={380}
					wrap={state.wrap}
					ariaLabel="HTML input"
				/>
			</div>

			{state.output && (
				<div className="result-grid">
					<Stat label="Before" value={formatBytes(before)} />
					<Stat label="After" value={formatBytes(after)} />
					<Stat label="Saved" value={percentSaved(before, after)} />
				</div>
			)}

			<div className="editor" style={{ minHeight: 220 }}>
				<div className="status-bar">
					<span>Minified HTML</span>
					<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
						{state.output && <span>{after} bytes</span>}
					</span>
				</div>
				<CodeArea
					value={state.output}
					onChange={() => undefined}
					placeholder="Minified HTML appears here"
					minHeight={180}
					wrap={state.wrap}
					readOnly
					ariaLabel="Minified HTML output"
				/>
			</div>
		</>
	);
}
