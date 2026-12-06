import { Download, Eraser, Minimize2, WrapText } from "lucide-react";
import { useState } from "react";
import { minify } from "csso";
import { Button, CodeArea, CopyButton, ErrorBox, Stat } from "../../components/ui";
import { byteLength, downloadText, formatBytes, percentSaved } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface CssState {
	input: string;
	output: string;
	wrap: boolean;
}

const minifyCss = minify as (source: string) => { css: string };

const INITIAL: CssState = { input: "", output: "", wrap: false };

const PLACEHOLDER = `/* Buttons */
.btn {
  display: inline-flex;
  align-items: center;
  padding: 8px 16px;
  border-radius: 8px;
  background: #2563eb;
  color: #ffffff;
}

.btn:hover {
  background: #1d4ed8;
}`;

export default function CssMinifier({ id }: ToolProps) {
	const [state, setState] = useShareState<CssState>(id, INITIAL);
	const [error, setError] = useState<string | null>(null);

	const runMinify = () => {
		try {
			const result = minifyCss(state.input);
			setState({ ...state, output: result.css });
			setError(null);
		} catch (cause) {
			setState({ ...state, output: "" });
			setError(cause instanceof Error ? cause.message : String(cause));
		}
	};

	const clear = () => {
		setState({ ...INITIAL, wrap: state.wrap });
		setError(null);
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
				<Button onClick={() => downloadText("minified.css", state.output, "text/css")} disabled={!state.output}>
					<Download />
					Download
				</Button>
				<Button variant="ghost" onClick={clear}>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				<span className="tiny faint">Removes comments and redundant whitespace.</span>
			</div>

			<div className="editor" style={{ minHeight: 420 }}>
				<div className="status-bar">
					<span>text/css</span>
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
					onChange={input => {
						setError(null);
						setState({ ...state, input, output: "" });
					}}
					placeholder={PLACEHOLDER}
					minHeight={380}
					wrap={state.wrap}
					ariaLabel="CSS input"
				/>
			</div>

			{error && <ErrorBox>{error}</ErrorBox>}

			{state.output && (
				<div className="result-grid">
					<Stat label="Before" value={formatBytes(before)} />
					<Stat label="After" value={formatBytes(after)} />
					<Stat label="Saved" value={percentSaved(before, after)} />
				</div>
			)}

			<div className="editor" style={{ minHeight: 220 }}>
				<div className="status-bar">
					<span>Minified CSS</span>
					<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
						{state.output && <span>{after} bytes</span>}
					</span>
				</div>
				<CodeArea
					value={state.output}
					onChange={() => undefined}
					placeholder="Minified CSS appears here"
					minHeight={180}
					wrap={state.wrap}
					readOnly
					ariaLabel="Minified CSS output"
				/>
			</div>
		</>
	);
}
