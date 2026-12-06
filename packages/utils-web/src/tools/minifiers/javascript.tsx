import { Download, Eraser, Minimize2, WrapText } from "lucide-react";
import { useState } from "react";
import { minify } from "terser";
import { Button, CodeArea, CopyButton, ErrorBox, Stat, Toggle } from "../../components/ui";
import { byteLength, downloadText, formatBytes, percentSaved } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface JavaScriptState {
	input: string;
	output: string;
	compress: boolean;
	mangle: boolean;
	wrap: boolean;
}

const INITIAL: JavaScriptState = { input: "", output: "", compress: true, mangle: true, wrap: false };

const PLACEHOLDER = `// Format a greeting for the console.
function greet(name) {
  const message = \`Hello, \${name}!\`;
  console.log(message);
  return message;
}

greet("world");`;

export default function JavaScriptMinifier({ id }: ToolProps) {
	const [state, setState] = useShareState<JavaScriptState>(id, INITIAL);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const runMinify = async () => {
		const source = state.input;
		setBusy(true);
		try {
			const result = await minify(source, {
				compress: state.compress,
				mangle: state.mangle,
				format: { comments: false },
			});
			setState(current => (current.input === source ? { ...current, output: result.code ?? "" } : current));
			setError(null);
		} catch (cause) {
			setState(current => (current.input === source ? { ...current, output: "" } : current));
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setBusy(false);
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
				<Button variant="primary" onClick={runMinify} disabled={!state.input.trim() || busy}>
					<Minimize2 />
					{busy ? "Minifying…" : "Minify"}
				</Button>
				<CopyButton value={state.output} />
				<Button
					onClick={() => downloadText("minified.js", state.output, "application/javascript")}
					disabled={!state.output}
				>
					<Download />
					Download
				</Button>
				<Button variant="ghost" onClick={clear}>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				<Toggle
					checked={state.compress}
					onChange={compress => setState({ ...state, compress, output: "" })}
					label="Compress"
				/>
				<Toggle
					checked={state.mangle}
					onChange={mangle => setState({ ...state, mangle, output: "" })}
					label="Mangle names"
				/>
			</div>

			<div className="editor" style={{ minHeight: 420 }}>
				<div className="status-bar">
					<span>application/javascript</span>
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
					ariaLabel="JavaScript input"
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
					<span>Minified JavaScript</span>
					<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
						{state.output && <span>{after} bytes</span>}
					</span>
				</div>
				<CodeArea
					value={state.output}
					onChange={() => undefined}
					placeholder="Minified JavaScript appears here"
					minHeight={180}
					wrap={state.wrap}
					readOnly
					ariaLabel="Minified JavaScript output"
				/>
			</div>
		</>
	);
}
