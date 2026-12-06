import { Eraser, Play, WrapText } from "lucide-react";
import { useEffect, useState } from "react";
import htmlPlugin from "prettier/plugins/html";
import prettier from "prettier/standalone";
import { Button, CodeArea, CopyButton, ErrorBox, Field, Segmented } from "../../components/ui";
import { byteLength } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

type Indent = "2" | "4";
type PrintWidth = "80" | "100" | "120";

interface HtmlState {
	input: string;
	indent: Indent;
	printWidth: PrintWidth;
	wrap: boolean;
}

const INITIAL: HtmlState = { input: "", indent: "2", printWidth: "100", wrap: false };

const PLACEHOLDER = `<!doctype html><html><head><title>Ahh Utils</title></head><body><main><h1>Hello</h1><p>Format me.</p></main></body></html>`;

function optionsFor(state: HtmlState) {
	return {
		parser: "html",
		plugins: [htmlPlugin],
		tabWidth: Number(state.indent),
		printWidth: Number(state.printWidth),
	};
}

export default function HtmlFormatter({ id }: ToolProps) {
	const [state, setState] = useShareState<HtmlState>(id, INITIAL);
	const [error, setError] = useState<string | null>(null);
	const [valid, setValid] = useState<boolean | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		if (!state.input.trim()) {
			setError(null);
			setValid(null);
			return;
		}
		let cancelled = false;
		const timer = setTimeout(() => {
			prettier
				.format(state.input, optionsFor(state))
				.then(() => {
					if (!cancelled) {
						setValid(true);
						setError(null);
					}
				})
				.catch((cause: unknown) => {
					if (!cancelled) {
						setValid(false);
						setError(cause instanceof Error ? cause.message : String(cause));
					}
				});
		}, 300);
		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [state.input, state.indent, state.printWidth]);

	const format = async () => {
		const source = state.input;
		setBusy(true);
		try {
			const output = await prettier.format(source, optionsFor(state));
			setState(current => (current.input === source ? { ...current, input: output } : current));
			setValid(true);
			setError(null);
		} catch (cause) {
			setValid(false);
			setError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setBusy(false);
		}
	};

	return (
		<>
			<div className="tool-actions">
				<Button variant="primary" onClick={format} disabled={!state.input.trim() || busy}>
					<Play />
					{busy ? "Formatting…" : "Format"}
				</Button>
				<CopyButton value={state.input} />
				<Button variant="ghost" onClick={() => setState({ ...INITIAL, wrap: state.wrap })}>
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
						]}
						label="Indent"
					/>
				</Field>
				<Field label="Print width">
					<Segmented
						value={state.printWidth}
						onChange={printWidth => setState({ ...state, printWidth })}
						options={[
							{ value: "80", label: "80" },
							{ value: "100", label: "100" },
							{ value: "120", label: "120" },
						]}
						label="Print width"
					/>
				</Field>
			</div>

			<div className="editor" style={{ minHeight: 460 }}>
				<div className="status-bar">
					<span>text/html</span>
					<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
						{valid === true && (
							<span className="status-ok">
								<span className="dot" />
								Valid
							</span>
						)}
						{valid === false && <span className="status-err">Invalid</span>}
						{state.input && <span>{byteLength(state.input)} bytes</span>}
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
					ariaLabel="HTML input"
				/>
			</div>

			{error && <ErrorBox>{error}</ErrorBox>}
		</>
	);
}
