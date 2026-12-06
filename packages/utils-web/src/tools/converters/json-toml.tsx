import { ArrowLeftRight, Eraser } from "lucide-react";
import { useMemo } from "react";
import { Button, CodeArea, CopyButton, ErrorBox, Tabs } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";
import { parse as parseToml, stringify as stringifyToml } from "smol-toml";

type Mode = "json2toml" | "toml2json";

interface JsonTomlState {
	input: string;
	mode: Mode;
}

const INITIAL: JsonTomlState = { input: "", mode: "json2toml" };

const JSON_SAMPLE = `{
  "package": {
    "name": "utils-web",
    "version": "1.0.0",
    "edition": "2024"
  },
  "dependencies": {
    "react": "19.3.1",
    "yaml": "2.9.1"
  },
  "features": ["fast", "local"]
}`;

const TOML_SAMPLE = `features = ["fast", "local"]

[package]
name = "utils-web"
version = "1.0.0"
edition = "2024"

[dependencies]
react = "19.3.1"
yaml = "2.9.1"
`;

export default function JsonTomlConverter({ id }: ToolProps) {
	const [state, setState] = useShareState<JsonTomlState>(id, INITIAL);
	const isJsonToToml = state.mode === "json2toml";

	const result = useMemo(() => {
		if (!state.input.trim()) return { output: "", error: null };
		try {
			if (isJsonToToml) {
				const value: unknown = JSON.parse(state.input);
				if (!value || typeof value !== "object" || Array.isArray(value)) {
					throw new Error("TOML needs a JSON object (a table) at the top level.");
				}
				return {
					output: stringifyToml(value as Parameters<typeof stringifyToml>[0]),
					error: null,
				};
			}
			const value = parseToml(state.input);
			return { output: JSON.stringify(value, null, 2) ?? "null", error: null };
		} catch (cause) {
			return { output: "", error: cause instanceof Error ? cause.message : String(cause) };
		}
	}, [state.input, isJsonToToml]);

	const swap = () => {
		if (!result.output) return;
		setState({
			input: result.output,
			mode: isJsonToToml ? "toml2json" : "json2toml",
		});
	};

	const loadSample = () => {
		setState({ ...state, input: isJsonToToml ? JSON_SAMPLE : TOML_SAMPLE });
	};

	return (
		<>
			<div className="tool-actions">
				<Tabs
					value={state.mode}
					onChange={mode => setState({ ...state, mode })}
					tabs={[
						{ value: "json2toml", label: "JSON → TOML" },
						{ value: "toml2json", label: "TOML → JSON" },
					]}
				/>
				<div className="spacer" />
				<Button onClick={loadSample}>Sample</Button>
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
				<div className="editor" style={{ minHeight: 460 }}>
					<div className="status-bar">
						<span>{isJsonToToml ? "application/json" : "application/toml"}</span>
						<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
							{result.output && (
								<span className="status-ok">
									<span className="dot" />
									Valid
								</span>
							)}
							{result.error && <span className="status-err">Invalid</span>}
							<span>{state.input.length} chars</span>
						</span>
					</div>
					<CodeArea
						value={state.input}
						onChange={input => setState({ ...state, input })}
						placeholder={isJsonToToml ? JSON_SAMPLE : TOML_SAMPLE}
						minHeight={420}
						wrap
						ariaLabel={isJsonToToml ? "JSON input" : "TOML input"}
					/>
				</div>
				<div className="editor" style={{ minHeight: 460 }}>
					<div className="status-bar">
						<span>{isJsonToToml ? "TOML" : "JSON"}</span>
						<span>{result.output ? `${result.output.length} chars` : "—"}</span>
					</div>
					<CodeArea
						value={result.output}
						onChange={() => undefined}
						placeholder="Converted output appears here"
						minHeight={420}
						readOnly
						ariaLabel="Converted output"
					/>
				</div>
			</div>

			{result.error && <ErrorBox>{result.error}</ErrorBox>}
		</>
	);
}
