import { useMemo } from "react";
import { Button, CodeArea, CopyButton, Hint, Panel, WarnBox } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface DiffState {
	left: string;
	right: string;
}

const INITIAL: DiffState = { left: "", right: "" };

const MAX_LINES = 2_000;
const CONTEXT = 3;

type OpType = "same" | "add" | "del";

interface DiffOp {
	type: OpType;
	text: string;
	left?: number;
	right?: number;
}

interface DiffResult {
	ops: DiffOp[];
	added: number;
	removed: number;
	unchanged: number;
	unified: string;
	tooLarge: boolean;
	leftLines: number;
	rightLines: number;
}

function splitLines(text: string): string[] {
	if (text === "") return [];
	return text.replace(/\r\n?/g, "\n").split("\n");
}

function buildDiff(leftText: string, rightText: string): DiffResult {
	const a = splitLines(leftText);
	const b = splitLines(rightText);
	const tooLarge = a.length > MAX_LINES || b.length > MAX_LINES;
	if (tooLarge) {
		return {
			ops: [],
			added: 0,
			removed: 0,
			unchanged: 0,
			unified: "",
			tooLarge,
			leftLines: a.length,
			rightLines: b.length,
		};
	}

	const n = a.length;
	const m = b.length;
	const width = m + 1;
	const table = new Uint16Array((n + 1) * width);
	for (let i = n - 1; i >= 0; i -= 1) {
		for (let j = m - 1; j >= 0; j -= 1) {
			table[i * width + j] =
				a[i] === b[j]
					? table[(i + 1) * width + j + 1] + 1
					: Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
		}
	}

	const ops: DiffOp[] = [];
	let added = 0;
	let removed = 0;
	let unchanged = 0;
	let i = 0;
	let j = 0;
	let leftLine = 1;
	let rightLine = 1;

	while (i < n && j < m) {
		if (a[i] === b[j]) {
			ops.push({ type: "same", text: a[i], left: leftLine, right: rightLine });
			leftLine += 1;
			rightLine += 1;
			unchanged += 1;
			i += 1;
			j += 1;
		} else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
			ops.push({ type: "del", text: a[i], left: leftLine });
			leftLine += 1;
			removed += 1;
			i += 1;
		} else {
			ops.push({ type: "add", text: b[j], right: rightLine });
			rightLine += 1;
			added += 1;
			j += 1;
		}
	}
	while (i < n) {
		ops.push({ type: "del", text: a[i], left: leftLine });
		leftLine += 1;
		removed += 1;
		i += 1;
	}
	while (j < m) {
		ops.push({ type: "add", text: b[j], right: rightLine });
		rightLine += 1;
		added += 1;
		j += 1;
	}

	return {
		ops,
		added,
		removed,
		unchanged,
		unified: buildUnified(ops),
		tooLarge,
		leftLines: a.length,
		rightLines: b.length,
	};
}

function buildUnified(ops: DiffOp[]): string {
	const changes = ops.map((op, index) => (op.type === "same" ? -1 : index)).filter(index => index >= 0);
	if (changes.length === 0) return "";

	const groups: { start: number; end: number }[] = [];
	for (const change of changes) {
		const start = Math.max(0, change - CONTEXT);
		const end = Math.min(ops.length - 1, change + CONTEXT);
		const last = groups[groups.length - 1];
		if (last && start <= last.end + 1) last.end = Math.max(last.end, end);
		else groups.push({ start, end });
	}

	const leftBefore = Array.from<number>({ length: ops.length + 1 }).fill(0);
	const rightBefore = Array.from<number>({ length: ops.length + 1 }).fill(0);
	leftBefore[0] = 0;
	rightBefore[0] = 0;
	ops.forEach((op, index) => {
		leftBefore[index + 1] = leftBefore[index] + (op.type === "add" ? 0 : 1);
		rightBefore[index + 1] = rightBefore[index] + (op.type === "del" ? 0 : 1);
	});

	const lines = ["--- before", "+++ after"];
	for (const group of groups) {
		let oldCount = 0;
		let newCount = 0;
		for (let index = group.start; index <= group.end; index += 1) {
			if (ops[index].type !== "add") oldCount += 1;
			if (ops[index].type !== "del") newCount += 1;
		}
		const oldStart = oldCount === 0 ? leftBefore[group.start] : leftBefore[group.start] + 1;
		const newStart = newCount === 0 ? rightBefore[group.start] : rightBefore[group.start] + 1;
		lines.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
		for (let index = group.start; index <= group.end; index += 1) {
			const op = ops[index];
			const prefix = op.type === "add" ? "+" : op.type === "del" ? "-" : " ";
			lines.push(prefix + op.text);
		}
	}
	return lines.join("\n");
}

const ROW_BACKGROUND: Record<OpType, string | undefined> = {
	add: "oklch(var(--accent) / 0.08)",
	del: "oklch(var(--err) / 0.08)",
	same: undefined,
};

export default function TextDiff({ id }: ToolProps) {
	const [state, setState] = useShareState<DiffState>(id, INITIAL);
	const diff = useMemo(() => buildDiff(state.left, state.right), [state.left, state.right]);
	const bothEmpty = state.left === "" && state.right === "";
	const identical = !diff.tooLarge && diff.ops.length > 0 && diff.added === 0 && diff.removed === 0;

	return (
		<>
			<div className="tool-actions">
				<CopyButton value={diff.unified} label="Copy unified diff" disabled={!diff.unified} />
				<Button variant="ghost" onClick={() => setState({ left: "", right: "" })}>
					Clear
				</Button>
				<div className="spacer" />
				{!diff.tooLarge && !bothEmpty && (
					<>
						<span className="chip chip-accent">+{diff.added} added</span>
						<span className="chip chip-err">−{diff.removed} removed</span>
						<span className="chip">{diff.unchanged} unchanged</span>
					</>
				)}
			</div>

			<div className="split">
				<div className="editor" style={{ minHeight: 300 }}>
					<div className="status-bar">
						<span>Original</span>
						<span>{diff.leftLines.toLocaleString()} lines</span>
					</div>
					<CodeArea
						value={state.left}
						onChange={left => setState({ ...state, left })}
						placeholder="Paste the original text here"
						minHeight={264}
						wrap
						ariaLabel="Original text"
					/>
				</div>
				<div className="editor" style={{ minHeight: 300 }}>
					<div className="status-bar">
						<span>Modified</span>
						<span>{diff.rightLines.toLocaleString()} lines</span>
					</div>
					<CodeArea
						value={state.right}
						onChange={right => setState({ ...state, right })}
						placeholder="Paste the modified text here"
						minHeight={264}
						wrap
						ariaLabel="Modified text"
					/>
				</div>
			</div>

			{diff.tooLarge && (
				<WarnBox>
					Too many lines to compare: {diff.leftLines.toLocaleString()} original and{" "}
					{diff.rightLines.toLocaleString()} modified. The limit is {MAX_LINES.toLocaleString()} lines per side.
				</WarnBox>
			)}

			{bothEmpty && <Hint>Paste text into both editors to see a line-by-line diff.</Hint>}

			{!diff.tooLarge && !bothEmpty && (
				<Panel
					title="Line diff"
					right={
						<span className="normal">
							{identical ? "No changes" : `${diff.added + diff.removed} changed lines`}
						</span>
					}
					flush
				>
					{identical ? (
						<div className="panel-body faint">The two texts are identical.</div>
					) : (
						<div
							style={{
								maxHeight: 480,
								overflow: "auto",
								fontFamily: "var(--font-mono)",
								fontSize: 12.5,
								lineHeight: 1.6,
							}}
						>
							{diff.ops.map((op, index) => (
								<div
									key={index}
									style={{
										display: "flex",
										alignItems: "flex-start",
										background: ROW_BACKGROUND[op.type],
									}}
								>
									<span
										style={{
											width: 46,
											flex: "none",
											padding: "0 8px 0 0",
											textAlign: "right",
											color: "oklch(var(--faint))",
											userSelect: "none",
										}}
									>
										{op.left ?? ""}
									</span>
									<span
										style={{
											width: 46,
											flex: "none",
											padding: "0 8px 0 0",
											textAlign: "right",
											color: "oklch(var(--faint))",
											userSelect: "none",
										}}
									>
										{op.right ?? ""}
									</span>
									<span
										style={{
											width: 18,
											flex: "none",
											textAlign: "center",
											color:
												op.type === "add"
													? "oklch(var(--accent))"
													: op.type === "del"
														? "oklch(var(--err))"
														: "oklch(var(--faint))",
											userSelect: "none",
										}}
									>
										{op.type === "add" ? "+" : op.type === "del" ? "-" : " "}
									</span>
									<span
										style={{
											flex: 1,
											minWidth: 0,
											paddingRight: 8,
											whiteSpace: "pre-wrap",
											overflowWrap: "anywhere",
										}}
									>
										{op.text || " "}
									</span>
								</div>
							))}
						</div>
					)}
				</Panel>
			)}
		</>
	);
}
