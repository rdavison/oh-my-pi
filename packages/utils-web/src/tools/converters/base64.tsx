import { ArrowLeftRight, Eraser } from "lucide-react";
import { useMemo } from "react";
import { Button, CodeArea, CopyButton, ErrorBox, Segmented, Toggle } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

type Mode = "encode" | "decode";

interface Base64State {
	input: string;
	mode: Mode;
	urlSafe: boolean;
}

const INITIAL: Base64State = { input: "", mode: "encode", urlSafe: false };

function bytesToBinary(bytes: Uint8Array): string {
	let binary = "";
	const chunkSize = 0x8000;
	for (let offset = 0; offset < bytes.length; offset += chunkSize) {
		const chunk = bytes.subarray(offset, offset + chunkSize);
		for (const byte of chunk) binary += String.fromCharCode(byte);
	}
	return binary;
}

function encodeBase64(input: string, urlSafe: boolean): string {
	const base64 = btoa(bytesToBinary(new TextEncoder().encode(input)));
	if (!urlSafe) return base64;
	return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase64(input: string, urlSafe: boolean): string {
	const cleaned = input.replace(/\s+/g, "");
	if (!cleaned) throw new Error("Enter Base64 data to decode.");
	const normalized = urlSafe ? cleaned.replace(/-/g, "+").replace(/_/g, "/") : cleaned;
	if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) {
		throw new Error(
			urlSafe
				? "Input is not valid Base64 or Base64URL."
				: "Input is not valid Base64. Enable URL-safe mode to accept - and _ characters.",
		);
	}
	const body = normalized.replace(/=+$/, "");
	if (body.length % 4 === 1) throw new Error("Base64 length is invalid (a single leftover character).");
	const padded = body + "=".repeat((4 - (body.length % 4)) % 4);
	let binary: string;
	try {
		binary = atob(padded);
	} catch {
		throw new Error("Input is not valid Base64.");
	}
	const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		throw new Error("Decoded bytes are not valid UTF-8 text.");
	}
}

export default function Base64Converter({ id }: ToolProps) {
	const [state, setState] = useShareState<Base64State>(id, INITIAL);

	const result = useMemo(() => {
		const isEncode = state.mode === "encode";
		if (isEncode ? !state.input : !state.input.trim()) {
			return { output: "", error: null, inBytes: 0, outBytes: 0 };
		}
		const inBytes = new TextEncoder().encode(state.input).length;
		try {
			const output = isEncode ? encodeBase64(state.input, state.urlSafe) : decodeBase64(state.input, state.urlSafe);
			return { output, error: null, inBytes, outBytes: new TextEncoder().encode(output).length };
		} catch (cause) {
			return { output: "", error: cause instanceof Error ? cause.message : String(cause), inBytes, outBytes: 0 };
		}
	}, [state.input, state.mode, state.urlSafe]);

	const swap = () => {
		if (!result.output) return;
		setState({
			...state,
			input: result.output,
			mode: state.mode === "encode" ? "decode" : "encode",
		});
	};

	const sourceLabel = state.mode === "encode" ? "Plain text" : state.urlSafe ? "Base64URL" : "Base64";
	const targetLabel = state.mode === "encode" ? (state.urlSafe ? "Base64URL" : "Base64") : "Plain text";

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
				<Toggle checked={state.urlSafe} onChange={urlSafe => setState({ ...state, urlSafe })} label="URL-safe" />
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
				<div className="editor" style={{ minHeight: 420 }}>
					<div className="status-bar">
						<span>{sourceLabel}</span>
						<span>{result.inBytes} bytes</span>
					</div>
					<CodeArea
						value={state.input}
						onChange={input => setState({ ...state, input })}
						placeholder={state.mode === "encode" ? "Text to encode…" : "Base64 to decode…"}
						minHeight={380}
						wrap
						ariaLabel="Base64 input"
					/>
				</div>
				<div className="editor" style={{ minHeight: 420 }}>
					<div className="status-bar">
						<span>{targetLabel}</span>
						<span>{result.output ? `${result.outBytes} bytes` : "—"}</span>
					</div>
					<CodeArea
						value={result.output}
						onChange={() => undefined}
						placeholder="Result appears here"
						minHeight={380}
						wrap
						readOnly
						ariaLabel="Base64 output"
					/>
				</div>
			</div>

			{result.error && <ErrorBox>{result.error}</ErrorBox>}
		</>
	);
}
