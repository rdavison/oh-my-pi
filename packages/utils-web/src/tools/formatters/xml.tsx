import { Eraser, Play, WrapText } from "lucide-react";
import { useEffect, useState } from "react";
import formatXml from "xml-formatter";
import { Button, CodeArea, CopyButton, ErrorBox, Field, Segmented, Toggle } from "../../components/ui";
import { byteLength } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

type Indent = "2" | "4";

interface XmlState {
	input: string;
	indent: Indent;
	collapseContent: boolean;
	wrap: boolean;
}

const INITIAL: XmlState = { input: "", indent: "2", collapseContent: false, wrap: false };

const PLACEHOLDER = `<?xml version="1.0" encoding="UTF-8"?><catalog><tool id="json"><title>JSON Formatter</title><category>formatters</category></tool><tool id="sql"><title>SQL Formatter</title><category>formatters</category></tool></catalog>`;

function optionsFor(state: XmlState) {
	return {
		indentation: state.indent === "2" ? "  " : "    ",
		collapseContent: state.collapseContent,
	};
}

function xmlParseError(source: string): string | null {
	const document = new DOMParser().parseFromString(source, "application/xml");
	return document.querySelector("parsererror")?.textContent?.trim() || null;
}

export default function XmlFormatter({ id }: ToolProps) {
	const [state, setState] = useShareState<XmlState>(id, INITIAL);
	const [error, setError] = useState<string | null>(null);
	const [valid, setValid] = useState<boolean | null>(null);

	useEffect(() => {
		if (!state.input.trim()) {
			setError(null);
			setValid(null);
			return;
		}
		const timer = setTimeout(() => {
			const problem = xmlParseError(state.input);
			if (problem) {
				setValid(false);
				setError(problem);
				return;
			}
			setValid(true);
			setError(null);
		}, 250);
		return () => clearTimeout(timer);
	}, [state.input]);

	const runFormat = () => {
		const problem = xmlParseError(state.input);
		if (problem) {
			setValid(false);
			setError(problem);
			return;
		}
		try {
			const output = formatXml(state.input, optionsFor(state));
			setState({ ...state, input: output });
			setValid(true);
			setError(null);
		} catch (cause) {
			setValid(false);
			setError(cause instanceof Error ? cause.message : String(cause));
		}
	};

	return (
		<>
			<div className="tool-actions">
				<Button variant="primary" onClick={runFormat} disabled={!state.input.trim()}>
					<Play />
					Format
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
				<Toggle
					checked={state.collapseContent}
					onChange={collapseContent => setState({ ...state, collapseContent })}
					label="Collapse content"
				/>
			</div>

			<div className="editor" style={{ minHeight: 460 }}>
				<div className="status-bar">
					<span>application/xml</span>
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
					ariaLabel="XML input"
				/>
			</div>

			{error && <ErrorBox>{error}</ErrorBox>}
		</>
	);
}
