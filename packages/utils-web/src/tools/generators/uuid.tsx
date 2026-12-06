import { RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, CopyButton, Field, Panel, Toggle } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface UuidState {
	count: number;
	uppercase: boolean;
}

const INITIAL: UuidState = { count: 5, uppercase: false };
const HISTORY_KEY = "utils:uuid-history";
const HISTORY_LIMIT = 20;

function clampCount(value: number): number {
	if (!Number.isFinite(value)) return 1;
	return Math.min(100, Math.max(1, Math.trunc(value)));
}

function randomUuid(): string {
	if (typeof crypto.randomUUID === "function") return crypto.randomUUID();

	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	bytes[6] = (bytes[6] & 0x0f) | 0x40;
	bytes[8] = (bytes[8] & 0x3f) | 0x80;
	const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function readHistory(): string[] {
	try {
		const raw = localStorage.getItem(HISTORY_KEY);
		if (!raw) return [];
		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		return parsed.filter((item): item is string => typeof item === "string").slice(0, HISTORY_LIMIT);
	} catch {
		return [];
	}
}

export default function UuidGenerator({ id }: ToolProps) {
	const [state, setState] = useShareState<UuidState>(id, INITIAL);
	const [values, setValues] = useState<string[]>(() =>
		Array.from({ length: clampCount(state.count) }, () => randomUuid()),
	);
	const [history, setHistory] = useState<string[]>(readHistory);

	useEffect(() => {
		try {
			localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
		} catch {
			// History is a convenience; storage can be blocked or full.
		}
	}, [history]);

	const generate = () => {
		const next = Array.from({ length: clampCount(state.count) }, () => randomUuid());
		setValues(next);
		setHistory(current => [...next, ...current].slice(0, HISTORY_LIMIT));
	};

	const copyAll = values.map(value => (state.uppercase ? value.toUpperCase() : value)).join("\n");

	return (
		<>
			<div className="tool-actions">
				<Button variant="primary" onClick={generate}>
					<RefreshCw />
					Generate
				</Button>
				<CopyButton value={copyAll} label="Copy all" disabled={values.length === 0} />
				<div className="spacer" />
				<Field label="Count" hint="1–100">
					<input
						className="input"
						type="number"
						min={1}
						max={100}
						value={state.count}
						onChange={event => {
							const next = Number(event.target.value);
							if (Number.isFinite(next)) setState(current => ({ ...current, count: clampCount(next) }));
						}}
						style={{ width: 88 }}
						aria-label="Number of UUIDs"
					/>
				</Field>
				<Toggle
					checked={state.uppercase}
					onChange={uppercase => setState(current => ({ ...current, uppercase }))}
					label="Uppercase"
				/>
			</div>

			<Panel
				title="Generated UUIDs"
				right={
					<span className="tiny faint">
						v4 · {values.length} {values.length === 1 ? "value" : "values"}
					</span>
				}
			>
				{values.length === 0 ? (
					<span className="faint small">No UUIDs generated yet.</span>
				) : (
					<div style={{ display: "flex", flexDirection: "column" }}>
						{values.map((value, index) => {
							const display = state.uppercase ? value.toUpperCase() : value;
							return (
								<div
									key={value}
									className="row-between"
									style={{
										padding: "7px 0",
										borderBottom: index === values.length - 1 ? "none" : "1px solid oklch(var(--border))",
									}}
								>
									<span className="mono break grow">{display}</span>
									<CopyButton value={display} label="" size="sm" className="btn-ghost" />
								</div>
							);
						})}
					</div>
				)}
			</Panel>

			<Panel
				title="Recent history"
				right={
					<Button variant="ghost" size="sm" onClick={() => setHistory([])} disabled={history.length === 0}>
						<Trash2 />
						Clear
					</Button>
				}
			>
				{history.length === 0 ? (
					<span className="faint small">Generated UUIDs are kept here (up to 20).</span>
				) : (
					<div style={{ display: "flex", flexDirection: "column" }}>
						{history.map(value => {
							const display = state.uppercase ? value.toUpperCase() : value;
							return (
								<div
									key={value}
									className="row-between"
									style={{ padding: "5px 0", borderBottom: "1px solid oklch(var(--border))" }}
								>
									<span className="mono break grow small">{display}</span>
									<CopyButton value={display} label="" size="sm" className="btn-ghost" />
								</div>
							);
						})}
					</div>
				)}
			</Panel>
		</>
	);
}
