import { ArrowLeftRight, Eraser } from "lucide-react";
import { useMemo } from "react";
import { Button, CodeArea, CopyButton, ErrorBox, Segmented } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

type Mode = "encode" | "decode";
type Scope = "component" | "uri";

interface UrlState {
	input: string;
	mode: Mode;
	scope: Scope;
}

const INITIAL: UrlState = { input: "", mode: "encode", scope: "component" };

function apply(input: string, mode: Mode, scope: Scope): string {
	if (mode === "encode") return scope === "component" ? encodeURIComponent(input) : encodeURI(input);
	return scope === "component" ? decodeURIComponent(input) : decodeURI(input);
}

function describe(cause: unknown): string {
	const message = cause instanceof Error ? cause.message : String(cause);
	if (cause instanceof URIError || /malformed|URI error/i.test(message)) {
		return "Input contains an invalid percent-encoding sequence (for example a lone % or %ZZ).";
	}
	return message;
}

export default function UrlEncoderDecoder({ id }: ToolProps) {
	const [state, setState] = useShareState<UrlState>(id, INITIAL);

	const result = useMemo(() => {
		if (!state.input) return { output: "", error: null };
		try {
			return { output: apply(state.input, state.mode, state.scope), error: null };
		} catch (cause) {
			return { output: "", error: describe(cause) };
		}
	}, [state.input, state.mode, state.scope]);

	const swap = () => {
		if (!result.output) return;
		setState({
			...state,
			input: result.output,
			mode: state.mode === "encode" ? "decode" : "encode",
		});
	};

	return (
		<>
			<div className="tool-actions">
				<Segmented
					value={state.mode}
					onChange={mode => setState({ ...state, mode })}
					options={[
						{ value: "encode", label: "Encode" },
						{ value: "decode", label: "Decode" },
					]}
					label="Direction"
				/>
				<Segmented
					value={state.scope}
					onChange={scope => setState({ ...state, scope })}
					options={[
						{ value: "component", label: "Component" },
						{ value: "uri", label: "Full URI" },
					]}
					label="Scope"
				/>
				<Button onClick={swap} disabled={!result.output}>
					<ArrowLeftRight />
					Swap
				</Button>
				<CopyButton value={result.output} />
				<Button variant="ghost" onClick={() => setState({ ...state, input: "" })}>
					<Eraser />
					Clear
				</Button>
			</div>

			<div className="split">
				<div className="editor" style={{ minHeight: 390 }}>
					<div className="status-bar">
						<span>{state.mode === "encode" ? "Raw" : "Encoded"}</span>
						<span>{new TextEncoder().encode(state.input).length} bytes</span>
					</div>
					<CodeArea
						value={state.input}
						onChange={input => setState({ ...state, input })}
						placeholder={
							state.mode === "encode"
								? state.scope === "component"
									? "Value with spaces & symbols…"
									: "https://example.com/path?q=hello world#frag"
								: "hello%20world%26more"
						}
						minHeight={350}
						wrap
						ariaLabel="URL input"
					/>
				</div>
				<div className="editor" style={{ minHeight: 390 }}>
					<div className="status-bar">
						<span>{state.mode === "encode" ? "Encoded" : "Decoded"}</span>
						<span>{result.output ? `${result.output.length} chars` : "—"}</span>
					</div>
					<CodeArea
						value={result.output}
						onChange={() => undefined}
						placeholder="Result appears here"
						minHeight={350}
						wrap
						readOnly
						ariaLabel="URL output"
					/>
				</div>
			</div>

			{result.error && <ErrorBox>{result.error}</ErrorBox>}
		</>
	);
}
