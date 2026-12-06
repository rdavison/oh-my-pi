import { ArrowLeftRight, Eraser } from "lucide-react";
import { useMemo } from "react";
import { Button, CodeArea, CopyButton, ErrorBox, Tabs } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";
import { parse as parseYaml, stringify as stringifyYaml } from "yaml";

type Mode = "json2yaml" | "yaml2json";

interface JsonYamlState {
	input: string;
	mode: Mode;
}

const INITIAL: JsonYamlState = { input: "", mode: "json2yaml" };

const JSON_SAMPLE = `{
  "name": "utils-web",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "bun --hot index.html",
    "build": "bun build ./index.html"
  },
  "tags": ["bun", "react", "typescript"]
}`;

const YAML_SAMPLE = `name: utils-web
version: 1.0.0
private: true
scripts:
  dev: bun --hot index.html
  build: bun build ./index.html
tags:
  - bun
  - react
  - typescript
`;

export default function JsonYamlConverter({ id }: ToolProps) {
	const [state, setState] = useShareState<JsonYamlState>(id, INITIAL);
	const isJsonToYaml = state.mode === "json2yaml";

	const result = useMemo(() => {
		if (!state.input.trim()) return { output: "", error: null };
		try {
			if (isJsonToYaml) {
				const value: unknown = JSON.parse(state.input);
				return { output: stringifyYaml(value, { indent: 2, lineWidth: 0 }), error: null };
			}
			const value: unknown = parseYaml(state.input);
			return { output: JSON.stringify(value, null, 2) ?? "null", error: null };
		} catch (cause) {
			return { output: "", error: cause instanceof Error ? cause.message : String(cause) };
		}
	}, [state.input, isJsonToYaml]);

	const swap = () => {
		if (!result.output) return;
		setState({
			input: result.output,
			mode: isJsonToYaml ? "yaml2json" : "json2yaml",
		});
	};

	const loadSample = () => {
		setState({ ...state, input: isJsonToYaml ? JSON_SAMPLE : YAML_SAMPLE });
	};

	return (
		<>
			<div className="tool-actions">
				<Tabs
					value={state.mode}
					onChange={mode => setState({ ...state, mode })}
					tabs={[
						{ value: "json2yaml", label: "JSON → YAML" },
						{ value: "yaml2json", label: "YAML → JSON" },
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
						<span>{isJsonToYaml ? "application/json" : "application/yaml"}</span>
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
						placeholder={isJsonToYaml ? JSON_SAMPLE : YAML_SAMPLE}
						minHeight={420}
						wrap
						ariaLabel={isJsonToYaml ? "JSON input" : "YAML input"}
					/>
				</div>
				<div className="editor" style={{ minHeight: 460 }}>
					<div className="status-bar">
						<span>{isJsonToYaml ? "YAML" : "JSON"}</span>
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
