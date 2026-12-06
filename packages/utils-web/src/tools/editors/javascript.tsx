import { Eraser, FileCode, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import babel from "prettier/plugins/babel";
import estree from "prettier/plugins/estree";
import prettier from "prettier/standalone";
import { Button, CodeArea, CopyButton, ErrorBox, Panel, Toggle } from "../../components/ui";
import { pushConsole } from "../../lib/console";
import { byteLength } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface JavaScriptState {
	code: string;
	wrap: boolean;
}

type InlineLevel = "log" | "info" | "warn" | "error" | "result";

interface InlineLine {
	level: InlineLevel;
	text: string;
}

const SAMPLE = `const values = [5, 3, 8, 1, 9, 2, 7, 4, 6];

console.log("Original values:", values);

const sorted = [...values].sort((a, b) => a - b);
console.log("Sorted values:", sorted);

const total = sorted.reduce((sum, value) => sum + value, 0);
console.info("Total:", total);
console.warn("Everything runs locally inside a sandboxed iframe.");

sorted.length;`;

const INITIAL: JavaScriptState = { code: SAMPLE, wrap: false };
const LEVELS = ["log", "info", "warn", "error", "result"] as const;

function isInlineLevel(value: unknown): value is InlineLevel {
	return typeof value === "string" && (LEVELS as readonly string[]).includes(value);
}

function buildRunner(runId: number, code: string): string {
	const embedded = JSON.stringify(code).replace(/<\/script/gi, "<\\/script");

	return `<!doctype html>
<html>
<head><meta charset="utf-8" /></head>
<body>
<script>
(function () {
  "use strict";
  var RUN = ${runId};
  function serialize(value) {
    if (typeof value === "string") return value;
    if (value instanceof Error) return value.name + ": " + value.message;
    if (typeof value === "undefined") return "undefined";
    if (typeof value === "bigint") return String(value) + "n";
    if (typeof value === "function") return value.toString();
    try {
      var json = JSON.stringify(value, null, 2);
      return typeof json === "string" ? json : String(value);
    } catch (error) {
      return String(value);
    }
  }
  function post(level, values) {
    var parts = [];
    for (var index = 0; index < values.length; index += 1) parts.push(serialize(values[index]));
    parent.postMessage({ source: "js-editor", run: RUN, level: level, text: parts.join(" ") }, "*");
  }
  ["log", "info", "warn", "error"].forEach(function (level) {
    console[level] = function () {
      post(level, Array.prototype.slice.call(arguments));
    };
  });
  window.onerror = function (message, source, line, column) {
    post("error", [String(message) + (line ? " (line " + line + ":" + column + ")" : "")]);
    return false;
  };
  window.addEventListener("unhandledrejection", function (event) {
    post("error", ["Unhandled rejection: " + serialize(event.reason)]);
  });
  try {
    var evalResult = (0, eval)(${embedded});
    if (typeof evalResult !== "undefined") post("result", [evalResult]);
  } catch (error) {
    if (error instanceof Error) {
      post("error", [error.name + ": " + error.message + (error.stack ? "\\n" + String(error.stack) : "")]);
    } else {
      post("error", [serialize(error)]);
    }
  }
  post("done", []);
})();
</script>
</body>
</html>`;
}

export default function JavaScriptEditor({ id }: ToolProps) {
	const [state, setState] = useShareState<JavaScriptState>(id, INITIAL);
	const [runner, setRunner] = useState<string | null>(null);
	const [runKey, setRunKey] = useState(0);
	const [lines, setLines] = useState<InlineLine[]>([]);
	const [running, setRunning] = useState(false);
	const [elapsed, setElapsed] = useState<number | null>(null);
	const [formatError, setFormatError] = useState<string | null>(null);
	const [formatting, setFormatting] = useState(false);

	const frameRef = useRef<HTMLIFrameElement>(null);
	const latestRun = useRef(0);
	const startedAt = useRef(0);

	useEffect(() => {
		const handleMessage = (event: MessageEvent<unknown>) => {
			if (frameRef.current && event.source && event.source !== frameRef.current.contentWindow) return;
			const data = event.data;
			if (!data || typeof data !== "object") return;
			const payload = data as { source?: unknown; run?: unknown; level?: unknown; text?: unknown };
			if (payload.source !== "js-editor" || payload.run !== latestRun.current) return;
			if (payload.level === "done") {
				setRunning(false);
				setElapsed(Date.now() - startedAt.current);
				return;
			}
			const level = payload.level;
			const text = payload.text;
			if (!isInlineLevel(level) || typeof text !== "string") return;
			pushConsole(level, text);
			setLines(current => [...current, { level, text }]);
		};
		window.addEventListener("message", handleMessage);
		return () => window.removeEventListener("message", handleMessage);
	}, []);

	const run = () => {
		if (!state.code.trim()) return;
		latestRun.current += 1;
		const runId = latestRun.current;
		startedAt.current = Date.now();
		setLines([]);
		setElapsed(null);
		setRunning(true);
		setFormatError(null);
		setRunKey(runId);
		setRunner(buildRunner(runId, state.code));
	};

	const format = async () => {
		if (!state.code.trim()) return;
		setFormatting(true);
		try {
			const formatted = await prettier.format(state.code, {
				parser: "babel",
				plugins: [babel, estree],
				printWidth: 100,
				tabWidth: 2,
				semi: true,
				singleQuote: false,
			});
			setState(current => ({ ...current, code: formatted }));
			setFormatError(null);
		} catch (cause) {
			setFormatError(cause instanceof Error ? cause.message : String(cause));
		} finally {
			setFormatting(false);
		}
	};

	const clear = () => {
		latestRun.current += 1;
		setState(current => ({ ...current, code: "" }));
		setRunner(null);
		setLines([]);
		setRunning(false);
		setElapsed(null);
		setFormatError(null);
	};

	const linesOfCode = state.code ? state.code.split("\n").length : 0;

	return (
		<>
			<div className="tool-actions">
				<Button variant="primary" onClick={run} disabled={!state.code.trim()}>
					<Play />
					{running ? "Running…" : "Run"}
				</Button>
				<Button onClick={format} disabled={!state.code.trim() || formatting}>
					{formatting ? "Formatting…" : "Format"}
				</Button>
				<CopyButton value={state.code} />
				<Button variant="ghost" onClick={clear} disabled={!state.code}>
					<Eraser />
					Clear
				</Button>
				<Button
					variant="ghost"
					onClick={() => {
						setState(current => ({ ...current, code: SAMPLE }));
						setFormatError(null);
					}}
				>
					<FileCode />
					Sample
				</Button>
				<div className="spacer" />
				<Toggle checked={state.wrap} onChange={wrap => setState(current => ({ ...current, wrap }))} label="Wrap" />
			</div>

			<div className="editor" style={{ minHeight: 460 }}>
				<div className="status-bar">
					<span>main.js</span>
					<span>
						{linesOfCode} {linesOfCode === 1 ? "line" : "lines"} · {byteLength(state.code)} B
					</span>
				</div>
				<CodeArea
					value={state.code}
					onChange={code => setState(current => ({ ...current, code }))}
					placeholder={'console.log("Hello, world!");'}
					minHeight={426}
					wrap={state.wrap}
					ariaLabel="JavaScript source"
				/>
			</div>

			{formatError && <ErrorBox>{formatError}</ErrorBox>}

			<Panel
				title="Output"
				right={
					<span className="tiny faint">
						{running
							? "Running…"
							: elapsed !== null
								? `${elapsed} ms`
								: `${lines.length} message${lines.length === 1 ? "" : "s"}`}
					</span>
				}
				flush
			>
				<div className="output" style={{ minHeight: 132, maxHeight: 360, border: 0, background: "transparent" }}>
					{lines.length === 0 ? (
						<span className="faint">
							Press Run to execute the code. console output is also mirrored to the Console dock.
						</span>
					) : (
						lines.map((line, index) => (
							<div key={`${index}-${line.level}`} style={{ display: "flex", gap: 10 }}>
								<span
									className={line.level === "error" ? "tiny status-err" : "tiny faint"}
									style={{ minWidth: 46, paddingTop: 1, textTransform: "uppercase" }}
								>
									{line.level}
								</span>
								<span className="mono break" style={{ whiteSpace: "pre-wrap" }}>
									{line.text}
								</span>
							</div>
						))
					)}
				</div>
			</Panel>

			{runner !== null && (
				<iframe
					key={runKey}
					ref={frameRef}
					title="JavaScript runner"
					sandbox="allow-scripts"
					srcDoc={runner}
					style={{ position: "absolute", width: 1, height: 1, border: 0, opacity: 0, pointerEvents: "none" }}
				/>
			)}
		</>
	);
}
