import DOMPurify from "dompurify";
import hljs from "highlight.js/lib/common";
import { Eraser, FileText } from "lucide-react";
import { marked } from "marked";
import { useMemo } from "react";
import "highlight.js/styles/github-dark-dimmed.css";
import { Button, CodeArea, CopyButton, ErrorBox, Panel, Toggle } from "../../components/ui";
import { byteLength } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface MarkdownState {
	markdown: string;
	wrap: boolean;
}

const SAMPLE = [
	"# Markdown Preview",
	"",
	"Write **Markdown** on the left and see the rendered result immediately. Tables, task lists, and fenced code blocks are supported.",
	"",
	"## Features",
	"",
	"- GitHub-flavored Markdown",
	"- Syntax highlighting for common languages",
	"- Sanitized HTML output",
	"- Shareable links",
	"",
	"## Code",
	"",
	"```js",
	'const greeting = "Hello, world!";',
	"console.log(greeting);",
	"```",
	"",
	"## Table",
	"",
	"| Tool | Category |",
	"| --- | --- |",
	"| JSON Formatter | Formatters |",
	"| UUID Generator | Generators |",
	"| Regex Tester | Tools |",
	"",
	"> Everything renders locally in your browser.",
	"",
	"1. Edit the source",
	"2. Check the preview",
	"3. Copy the rendered HTML",
].join("\n");

const INITIAL: MarkdownState = { markdown: SAMPLE, wrap: false };

const renderer = new marked.Renderer();
renderer.code = ({ text, lang }) => {
	const language = lang && hljs.getLanguage(lang) ? lang : "plaintext";
	const highlighted = hljs.highlight(text, { language }).value;
	return `<pre><code class="hljs language-${language}">${highlighted}</code></pre>`;
};

export default function MarkdownPreview({ id }: ToolProps) {
	const [state, setState] = useShareState<MarkdownState>(id, INITIAL);

	const rendered = useMemo(() => {
		try {
			const html = marked.parse(state.markdown, { gfm: true, renderer, async: false }) as string;
			return { html: DOMPurify.sanitize(html), error: null };
		} catch (cause) {
			return { html: "", error: cause instanceof Error ? cause.message : String(cause) };
		}
	}, [state.markdown]);

	const words = state.markdown.trim() ? state.markdown.trim().split(/\s+/).length : 0;
	const lines = state.markdown ? state.markdown.split("\n").length : 0;

	return (
		<>
			<div className="tool-actions">
				<CopyButton value={rendered.html} label="Copy HTML" disabled={!rendered.html} />
				<Button
					variant="ghost"
					onClick={() => setState(current => ({ ...current, markdown: "" }))}
					disabled={!state.markdown}
				>
					<Eraser />
					Clear
				</Button>
				<Button variant="ghost" onClick={() => setState(current => ({ ...current, markdown: SAMPLE }))}>
					<FileText />
					Sample
				</Button>
				<div className="spacer" />
				<Toggle checked={state.wrap} onChange={wrap => setState(current => ({ ...current, wrap }))} label="Wrap" />
			</div>

			<div className="split">
				<div className="editor" style={{ minHeight: 540 }}>
					<div className="status-bar">
						<span>README.md</span>
						<span>
							{lines} {lines === 1 ? "line" : "lines"} · {words} {words === 1 ? "word" : "words"} ·{" "}
							{byteLength(state.markdown)} B
						</span>
					</div>
					<CodeArea
						value={state.markdown}
						onChange={markdown => setState(current => ({ ...current, markdown }))}
						placeholder="# Hello, Markdown"
						minHeight={506}
						wrap={state.wrap}
						ariaLabel="Markdown source"
					/>
				</div>

				<Panel title="Preview" flush bodyClassName="panel-body tight">
					<div className="markdown" style={{ minHeight: 506, maxHeight: 506, overflow: "auto" }}>
						{rendered.html ? (
							<div dangerouslySetInnerHTML={{ __html: rendered.html }} />
						) : (
							<p className="faint">Preview appears here.</p>
						)}
					</div>
				</Panel>
			</div>

			{rendered.error && <ErrorBox>{rendered.error}</ErrorBox>}
		</>
	);
}
