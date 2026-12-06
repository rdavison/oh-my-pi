import { Clock, Eraser } from "lucide-react";
import { useMemo } from "react";
import { Button, CodeArea, ErrorBox, Field, Panel, ResultCard, Segmented } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

type Unit = "auto" | "s" | "ms";

interface TimestampState {
	input: string;
	unit: Unit;
	date: string;
}

const INITIAL: TimestampState = { input: "", unit: "auto", date: "" };

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
	["year", 31_536_000_000],
	["month", 2_592_000_000],
	["week", 604_800_000],
	["day", 86_400_000],
	["hour", 3_600_000],
	["minute", 60_000],
	["second", 1_000],
];

function localDateTimeValue(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
		date.getMinutes(),
	)}:${pad(date.getSeconds())}`;
}

function relativeTime(ms: number, now: number): string {
	const diff = ms - now;
	const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
	for (const [unit, size] of RELATIVE_UNITS) {
		if (Math.abs(diff) >= size) return formatter.format(Math.round(diff / size), unit);
	}
	return formatter.format(Math.round(diff / 1_000), "second");
}

function parseTimestamp(input: string, unit: Unit): { ms: number; kind: "seconds" | "milliseconds" | "date" } {
	const trimmed = input.trim();
	if (!trimmed) throw new Error("Enter a timestamp or date.");
	if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) {
		const numeric = Number(trimmed);
		if (!Number.isFinite(numeric)) throw new Error("That number is too large to convert.");
		const detected =
			unit === "auto"
				? Math.abs(numeric) >= 100_000_000_000
					? "milliseconds"
					: "seconds"
				: unit === "s"
					? "seconds"
					: "milliseconds";
		const ms = detected === "seconds" ? numeric * 1_000 : numeric;
		if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15)
			throw new Error("That timestamp is outside the supported date range.");
		return { ms, kind: detected };
	}
	const ms = Date.parse(trimmed);
	if (Number.isNaN(ms)) {
		throw new Error("Enter epoch seconds/milliseconds or a date such as 2026-12-06T12:00:00Z or December 6, 2026.");
	}
	return { ms, kind: "date" };
}

export default function TimestampConverter({ id }: ToolProps) {
	const [state, setState] = useShareState<TimestampState>(id, INITIAL);

	const parsed = useMemo(() => {
		if (!state.input.trim())
			return { ms: null as number | null, kind: null as string | null, error: null as string | null };
		try {
			return { ...parseTimestamp(state.input, state.unit), error: null as string | null };
		} catch (cause) {
			return {
				ms: null as number | null,
				kind: null as string | null,
				error: cause instanceof Error ? cause.message : String(cause),
			};
		}
	}, [state.input, state.unit]);

	const epoch = useMemo(() => {
		if (!state.date) return { seconds: "", milliseconds: "", error: null as string | null };
		const ms = new Date(state.date).getTime();
		if (Number.isNaN(ms)) return { seconds: "", milliseconds: "", error: "Pick a valid date and time." };
		return { seconds: String(Math.floor(ms / 1_000)), milliseconds: String(ms), error: null as string | null };
	}, [state.date]);

	const now = Date.now();
	const date = parsed.ms === null ? null : new Date(parsed.ms);

	const setNow = () => {
		const current = new Date();
		setState({
			...state,
			input: String(Math.floor(current.getTime() / 1_000)),
			date: localDateTimeValue(current),
			unit: "auto",
		});
	};

	return (
		<>
			<div className="tool-actions">
				<Button variant="primary" onClick={setNow}>
					<Clock />
					Now
				</Button>
				<Button variant="ghost" onClick={() => setState({ ...state, input: "", date: "" })}>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				<Field label="Units">
					<Segmented
						value={state.unit}
						onChange={unit => setState({ ...state, unit })}
						options={[
							{ value: "auto", label: "Auto" },
							{ value: "s", label: "Seconds" },
							{ value: "ms", label: "Milliseconds" },
						]}
						label="Timestamp units"
					/>
				</Field>
			</div>

			<div className="editor">
				<div className="status-bar">
					<span>Timestamp or date</span>
					<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
						{date && (
							<span className="status-ok">
								<span className="dot" />
								{parsed.kind}
							</span>
						)}
						{parsed.error && <span className="status-err">Invalid</span>}
					</span>
				</div>
				<CodeArea
					value={state.input}
					onChange={input => setState({ ...state, input })}
					placeholder="1700000000, 1700000000000, or 2026-12-06T12:00:00Z"
					minHeight={90}
					wrap
					ariaLabel="Timestamp or date input"
				/>
			</div>

			{parsed.error && <ErrorBox>{parsed.error}</ErrorBox>}

			{date && (
				<div className="result-grid">
					<ResultCard
						label="Local time"
						value={date.toLocaleString(undefined, { dateStyle: "full", timeStyle: "medium" })}
					/>
					<ResultCard
						label="UTC"
						value={date.toLocaleString("en-US", { timeZone: "UTC", dateStyle: "full", timeStyle: "medium" })}
					/>
					<ResultCard label="ISO 8601" value={date.toISOString()} />
					<ResultCard label="Relative" value={relativeTime(parsed.ms!, now)} />
				</div>
			)}

			{!state.input.trim() && !date && (
				<p className="hint">
					Paste an epoch timestamp or a date string. Auto mode treats 13-digit values as milliseconds and 10-digit
					values as seconds.
				</p>
			)}

			<Panel title="Date → Epoch" bodyClassName="panel-body">
				<div className="stack">
					<Field
						label="Local date and time"
						hint="Converts the selected local time to UNIX epoch seconds and milliseconds."
					>
						<input
							type="datetime-local"
							className="input"
							value={state.date}
							onChange={event => setState({ ...state, date: event.target.value })}
							step={1}
						/>
					</Field>
					{epoch.error && <ErrorBox>{epoch.error}</ErrorBox>}
					{epoch.seconds && (
						<div className="result-grid">
							<ResultCard label="Epoch seconds" value={epoch.seconds} />
							<ResultCard label="Epoch milliseconds" value={epoch.milliseconds} />
						</div>
					)}
					{!state.date && <p className="hint">Pick a date to produce epoch seconds and milliseconds.</p>}
				</div>
			</Panel>
		</>
	);
}
