import { Eraser, FileCode, Play } from "lucide-react";
import { useEffect, useState } from "react";
import htmlPlugin from "prettier/plugins/html";
import prettier from "prettier/standalone";
import { Button, CodeArea, CopyButton, ErrorBox, Toggle } from "../../components/ui";
import { byteLength } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface HtmlEditorState {
	html: string;
	wrap: boolean;
}

const SAMPLE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>HTML Editor Preview</title>
    <style>
      :root { color-scheme: dark; }
      body { margin: 0; padding: 32px; font: 15px/1.6 system-ui, sans-serif; background: #0f1115; color: #e8eaed; }
      .card { max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #2a2f3a; border-radius: 12px; background: #171a21; }
      h1 { margin: 0 0 8px; font-size: 20px; }
      p { margin: 0 0 18px; color: #9aa3b2; }
      button { padding: 8px 14px; border: 1px solid #3b4252; border-radius: 8px; background: #232733; color: inherit; font: inherit; cursor: pointer; }
      button:hover { border-color: #6ea8fe; }
      output { display: block; margin-top: 14px; color: #8ce99a; }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>Live HTML preview</h1>
      <p>Edit the markup and the preview updates after a short debounce.</p>
      <button id="counter" type="button">Clicked 0 times</button>
      <output id="status">Sandboxed scripts are enabled.</output>
    </main>
    <script>
      let count = 0;
      const button = document.getElementById("counter");
      button.addEventListener("click", () => {
        count += 1;
        button.textContent = "Clicked " + count + (count === 1 ? " time" : " times");
      });
    </script>
  </body>
</html>`;

const EMPTY_PREVIEW = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <style>
      html, body { height: 100%; margin: 0; }
      body { display: grid; place-items: center; background: #fff; color: #8a8f98; font: 13px/1.5 system-ui, sans-serif; }
    </style>
  </head>
  <body>Preview appears here</body>
</html>`;

const INITIAL: HtmlEditorState = { html: SAMPLE, wrap: false };

export default function HtmlEditor({ id }: ToolProps) {
	const [state, setState] = useShareState<HtmlEditorState>(id, INITIAL);
	const [preview, setPreview] = useState(state.html);
	const [error, setError] = useState<string | null>(null);
	const [formatting, setFormatting] = useState(false);

	useEffect(() => {
		const timer = setTimeout(() => setPreview(state.html), 300);
		return () => clearTimeout(timer);
	}, [state.html]);

	const format = async () => {
		if (!state.html.trim()) return;
		setFormatting(true);
		try {
			const formatted = await prettier.format(state.html, {
				parser: "html",
				plugins: [htmlPlugin],
				printWidth: 100,
				tabWidth: 2,
			});
			setState(current => ({ ...current, html: formatted }));
			setError(null);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setFormatting(false);
		}
	};

	const lines = state.html ? state.html.split("\n").length : 0;
	const previewDoc = preview.trim() ? preview : EMPTY_PREVIEW;

	return (
		<>
			<div className="tool-actions">
				<Button variant="primary" onClick={format} disabled={!state.html.trim() || formatting}>
					<Play />
					{formatting ? "Formatting…" : "Format"}
				</Button>
				<CopyButton value={state.html} />
				<Button
					variant="ghost"
					onClick={() => {
						setState(current => ({ ...current, html: "" }));
						setError(null);
					}}
					disabled={!state.html}
				>
					<Eraser />
					Clear
				</Button>
				<Button
					variant="ghost"
					onClick={() => {
						setState(current => ({ ...current, html: SAMPLE }));
						setError(null);
					}}
				>
					<FileCode />
					Sample
				</Button>
				<div className="spacer" />
				<Toggle checked={state.wrap} onChange={wrap => setState(current => ({ ...current, wrap }))} label="Wrap" />
			</div>

			<div className="split">
				<div className="editor" style={{ minHeight: 540 }}>
					<div className="status-bar">
						<span>index.html</span>
						<span>
							{lines} {lines === 1 ? "line" : "lines"} · {byteLength(state.html)} B
						</span>
					</div>
					<CodeArea
						value={state.html}
						onChange={html => setState(current => ({ ...current, html }))}
						placeholder="<!doctype html>…"
						minHeight={506}
						wrap={state.wrap}
						ariaLabel="HTML source"
					/>
				</div>

				<div className="editor" style={{ minHeight: 540 }}>
					<div className="status-bar">
						<span>Live preview</span>
						<span className="status-ok">
							<span className="dot" />
							300 ms debounce
						</span>
					</div>
					<iframe
						className="preview-frame"
						title="HTML preview"
						sandbox="allow-scripts allow-modals allow-forms"
						srcDoc={previewDoc}
						style={{ flex: 1, height: 506 }}
					/>
				</div>
			</div>

			{error && <ErrorBox>{error}</ErrorBox>}
		</>
	);
}
