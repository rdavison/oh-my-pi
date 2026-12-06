import { useMemo } from "react";
import { ErrorBox, Field, Hint, Panel, WarnBox } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface CronState {
	expression: string;
}

const INITIAL: CronState = { expression: "0 9 * * MON-FRI" };

const MONTH_NAMES: Record<string, number> = {
	jan: 1,
	feb: 2,
	mar: 3,
	apr: 4,
	may: 5,
	jun: 6,
	jul: 7,
	aug: 8,
	sep: 9,
	oct: 10,
	nov: 11,
	dec: 12,
};

const DOW_NAMES: Record<string, number> = {
	sun: 0,
	mon: 1,
	tue: 2,
	wed: 3,
	thu: 4,
	fri: 5,
	sat: 6,
};

const MONTH_LABELS = [
	"",
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
];

const DOW_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const MACROS: Record<string, string> = {
	"@hourly": "0 * * * *",
	"@daily": "0 0 * * *",
	"@midnight": "0 0 * * *",
	"@weekly": "0 0 * * 0",
	"@monthly": "0 0 1 * *",
	"@yearly": "0 0 1 1 *",
	"@annually": "0 0 1 1 *",
};

const EXAMPLES = ["*/15 * * * *", "0 9 * * MON-FRI", "0 0 1 * *", "30 2 * * 1-5", "@weekly", "0 22 * * 0,3"];

const FIELD_LABELS = ["Minute", "Hour", "Day-of-month", "Month", "Day-of-week"] as const;

interface CronSpec {
	minutes: number[];
	hours: number[];
	doms: number[];
	months: number[];
	dows: number[];
	domRestricted: boolean;
	dowRestricted: boolean;
}

interface ParsedCron {
	spec: CronSpec;
	description: string;
	runs: Date[];
	expanded: string;
}

function parseValue(token: string, label: string, min: number, max: number, names?: Record<string, number>): number {
	const trimmed = token.trim();
	if (names && Object.prototype.hasOwnProperty.call(names, trimmed.toLowerCase())) {
		return names[trimmed.toLowerCase()];
	}
	if (!/^\d+$/.test(trimmed)) {
		throw new Error(`${label} field: "${token}" is not a number or a known name.`);
	}
	const value = Number(trimmed);
	if (value < min || value > max) {
		throw new Error(`${label} field: ${value} is out of range ${min}-${max}.`);
	}
	return value;
}

function parseField(
	raw: string,
	label: string,
	min: number,
	max: number,
	names?: Record<string, number>,
	normalize?: (value: number) => number,
): number[] {
	const values = new Set<number>();
	const parts = raw.split(",");
	if (parts.length === 0 || parts.some(part => part.trim() === "")) {
		throw new Error(`${label} field contains an empty list item.`);
	}

	for (const part of parts) {
		const pieces = part.trim().split("/");
		if (pieces.length > 2) {
			throw new Error(`${label} field: "${part}" has more than one "/" step separator.`);
		}
		const base = pieces[0].trim();
		const stepText = pieces[1]?.trim();
		let step = 1;
		if (stepText !== undefined) {
			if (!/^\d+$/.test(stepText)) {
				throw new Error(`${label} field: step "${stepText}" must be a whole number.`);
			}
			step = Number(stepText);
			if (step < 1) throw new Error(`${label} field: step must be at least 1.`);
		}

		let start: number;
		let end: number;
		if (base === "*") {
			start = min;
			end = max;
		} else {
			const range = base.split("-");
			if (range.length > 2) {
				throw new Error(`${label} field: "${base}" is not a valid value or range.`);
			}
			start = parseValue(range[0], label, min, max, names);
			if (range.length === 2) {
				end = parseValue(range[1], label, min, max, names);
				if (start > end) {
					throw new Error(`${label} field: range "${base}" starts after it ends.`);
				}
			} else if (stepText !== undefined) {
				end = max;
			} else {
				end = start;
			}
		}

		for (let value = start; value <= end; value += step) {
			values.add(normalize ? normalize(value) : value);
		}
	}

	if (values.size === 0) throw new Error(`${label} field does not match any value.`);
	return [...values].sort((a, b) => a - b);
}

function parseCron(expression: string): ParsedCron {
	let text = expression.trim();
	const macro = MACROS[text.toLowerCase()];
	if (macro) {
		text = macro;
	} else if (text.startsWith("@")) {
		throw new Error(`Unknown macro "${text}". Supported macros: ${Object.keys(MACROS).join(", ")}.`);
	}

	const fields = text.split(/\s+/).filter(Boolean);
	if (fields.length !== 5) {
		throw new Error(`Expected 5 fields (minute hour day-of-month month day-of-week), but found ${fields.length}.`);
	}

	const normalizedDow = (value: number) => (value === 7 ? 0 : value);
	const minutes = parseField(fields[0], FIELD_LABELS[0], 0, 59);
	const hours = parseField(fields[1], FIELD_LABELS[1], 0, 23);
	const doms = parseField(fields[2], FIELD_LABELS[2], 1, 31);
	const months = parseField(fields[3], FIELD_LABELS[3], 1, 12, MONTH_NAMES);
	const dows = parseField(fields[4], FIELD_LABELS[4], 0, 7, DOW_NAMES, normalizedDow);

	const spec: CronSpec = {
		minutes,
		hours,
		doms,
		months,
		dows,
		domRestricted: !fields[2].startsWith("*"),
		dowRestricted: !fields[4].startsWith("*"),
	};

	return {
		spec,
		description: describeCron(spec),
		runs: nextRuns(spec),
		expanded: text,
	};
}

const pad = (value: number) => String(value).padStart(2, "0");

function isFull(values: number[], min: number, max: number): boolean {
	return values.length === max - min + 1 && values[0] === min && values[values.length - 1] === max;
}

function rangeText(values: number[], labels?: string[]): string {
	const sorted = [...values].sort((a, b) => a - b);
	const label = (value: number) => labels?.[value] ?? String(value);
	const chunks: string[] = [];
	let index = 0;
	while (index < sorted.length) {
		let end = index;
		while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end += 1;
		chunks.push(index === end ? label(sorted[index]) : `${label(sorted[index])}–${label(sorted[end])}`);
		index = end + 1;
	}
	return chunks.join(", ");
}

function stepOf(values: number[]): number | null {
	if (values.length < 2) return null;
	const step = values[1] - values[0];
	if (step <= 0) return null;
	for (let index = 2; index < values.length; index += 1) {
		if (values[index] - values[index - 1] !== step) return null;
	}
	return step;
}

function describeCron(spec: CronSpec): string {
	const minutesFull = isFull(spec.minutes, 0, 59);
	const hoursFull = isFull(spec.hours, 0, 23);
	const hourPhrase = spec.hours.length === 1 ? `hour ${pad(spec.hours[0])}` : `hours ${rangeText(spec.hours)}`;

	let time: string;
	if (minutesFull && hoursFull) {
		time = "Every minute";
	} else if (minutesFull) {
		time = `Every minute during ${hourPhrase}`;
	} else if (spec.minutes.length === 1) {
		const minute = spec.minutes[0];
		if (hoursFull) time = `At minute ${minute} past every hour`;
		else if (spec.hours.length === 1) time = `At ${pad(spec.hours[0])}:${pad(minute)}`;
		else time = `At ${spec.hours.map(hour => `${pad(hour)}:${pad(minute)}`).join(", ")}`;
	} else {
		const step = stepOf(spec.minutes);
		if (step !== null && step > 1 && hoursFull) {
			time =
				spec.minutes[0] === 0
					? `Every ${step} minutes`
					: `Every ${step} minutes starting at minute ${spec.minutes[0]}`;
		} else if (hoursFull) {
			time = `At minutes ${rangeText(spec.minutes)} of every hour`;
		} else if (spec.hours.length === 1) {
			time = `At minutes ${rangeText(spec.minutes)} of ${hourPhrase}`;
		} else {
			time = `At minutes ${rangeText(spec.minutes)} during ${hourPhrase}`;
		}
	}

	let days = "";
	const domLimited = !isFull(spec.doms, 1, 31);
	const dowLimited = !isFull(spec.dows, 0, 6);
	if (spec.domRestricted && spec.dowRestricted) {
		// Traditional cron ORs the two day fields when neither starts with "*".
		if (domLimited && dowLimited) {
			days += `, on day ${rangeText(spec.doms)} of the month or ${rangeText(spec.dows, DOW_LABELS)}`;
		}
	} else {
		const domPhrase = domLimited ? `day ${rangeText(spec.doms)} of the month` : "";
		const dowPhrase = dowLimited ? rangeText(spec.dows, DOW_LABELS) : "";
		if (domPhrase && dowPhrase) days += `, on ${domPhrase} and on ${dowPhrase}`;
		else if (domPhrase) days += `, on ${domPhrase}`;
		else if (dowPhrase) days += `, on ${dowPhrase}`;
	}
	if (!isFull(spec.months, 1, 12)) {
		days += `, in ${rangeText(spec.months, MONTH_LABELS)}`;
	}

	return `${time}${days}.`;
}

function dayMatches(spec: CronSpec, date: Date): boolean {
	if (!spec.months.includes(date.getMonth() + 1)) return false;
	const domMatch = spec.doms.includes(date.getDate());
	const dowMatch = spec.dows.includes(date.getDay());
	if (spec.domRestricted && spec.dowRestricted) return domMatch || dowMatch;
	return domMatch && dowMatch;
}

function nextRuns(spec: CronSpec, count = 5): Date[] {
	const runs: Date[] = [];
	const now = new Date();
	const start = new Date(now.getTime());
	start.setSeconds(0, 0);
	start.setMinutes(start.getMinutes() + 1);
	const startTime = start.getTime();
	const endTime = startTime + 366 * 24 * 60 * 60 * 1000;

	const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
	let guard = 0;
	while (cursor.getTime() <= endTime && runs.length < count && guard < 400) {
		guard += 1;
		if (dayMatches(spec, cursor)) {
			for (const hour of spec.hours) {
				for (const minute of spec.minutes) {
					const candidate = new Date(
						cursor.getFullYear(),
						cursor.getMonth(),
						cursor.getDate(),
						hour,
						minute,
						0,
						0,
					);
					const time = candidate.getTime();
					const unchanged =
						candidate.getFullYear() === cursor.getFullYear() &&
						candidate.getMonth() === cursor.getMonth() &&
						candidate.getDate() === cursor.getDate() &&
						candidate.getHours() === hour &&
						candidate.getMinutes() === minute;
					if (unchanged && time >= startTime && time <= endTime) runs.push(candidate);
					if (runs.length >= count) break;
				}
				if (runs.length >= count) break;
			}
		}
		cursor.setDate(cursor.getDate() + 1);
	}
	return runs;
}

function formatRun(date: Date, now: Date): string {
	const options: Intl.DateTimeFormatOptions = {
		weekday: "short",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	};
	if (date.getFullYear() !== now.getFullYear()) options.year = "numeric";
	return date.toLocaleString(undefined, options);
}

export default function CronParser({ id }: ToolProps) {
	const [state, setState] = useShareState<CronState>(id, INITIAL);
	const empty = state.expression.trim() === "";
	const now = new Date();

	const parsed = useMemo(() => {
		if (!state.expression.trim()) return { ok: true as const, data: null, error: null };
		try {
			return { ok: true as const, data: parseCron(state.expression), error: null };
		} catch (cause) {
			return {
				ok: false as const,
				data: null,
				error: cause instanceof Error ? cause.message : String(cause),
			};
		}
	}, [state.expression]);

	const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);

	return (
		<>
			<div className="tool-actions">
				<Field label="Cron expression" className="grow">
					<input
						className="input mono"
						value={state.expression}
						onChange={event => setState({ expression: event.target.value })}
						placeholder="0 9 * * MON-FRI"
						spellCheck={false}
						aria-label="Cron expression"
					/>
				</Field>
			</div>

			<div className="row">
				<span className="tiny faint">Examples</span>
				{EXAMPLES.map(example => (
					<button
						key={example}
						type="button"
						className="chip mono"
						style={{ background: "transparent", borderRadius: 0 }}
						onClick={() => setState({ expression: example })}
					>
						{example}
					</button>
				))}
			</div>

			{empty && <Hint>Enter a 5-field cron expression or a macro such as @daily.</Hint>}
			{parsed.error && <ErrorBox>{parsed.error}</ErrorBox>}

			{parsed.data && (
				<Panel
					title="Description"
					right={
						<span className="normal mono break" style={{ maxWidth: "55%", textAlign: "right" }}>
							{parsed.data.expanded}
						</span>
					}
				>
					<div style={{ fontSize: 14, lineHeight: 1.6 }}>{parsed.data.description}</div>
				</Panel>
			)}

			{parsed.data && (
				<Panel title="Next 5 runs" right={<span className="normal">{parsed.data.runs.length} scheduled</span>}>
					{parsed.data.runs.length === 0 ? (
						<WarnBox>No runs were found within the next 366 days.</WarnBox>
					) : (
						<div className="stack" style={{ gap: 6 }}>
							{parsed.data.runs.map((run, index) => (
								<div key={run.toISOString()} className="row" style={{ gap: 10 }}>
									<span className="mono" style={{ fontSize: 13 }}>
										{index + 1}.
									</span>
									<span className="mono" style={{ fontSize: 13 }}>
										{formatRun(run, now)}
									</span>
								</div>
							))}
						</div>
					)}
					<Hint>
						Times are shown in {timeZone || "your browser's local time zone"} and searched up to 366 days ahead.
						Cron has no timezone of its own.
					</Hint>
				</Panel>
			)}

			<Panel title="Syntax reference" flush>
				<div style={{ overflowX: "auto" }}>
					<table className="table">
						<thead>
							<tr>
								<th>Syntax</th>
								<th>Meaning</th>
								<th>Example</th>
							</tr>
						</thead>
						<tbody>
							<tr>
								<td className="mono">*</td>
								<td>Any value</td>
								<td className="mono">* * * * *</td>
							</tr>
							<tr>
								<td className="mono">,</td>
								<td>List of values</td>
								<td className="mono">0 9,17 * * *</td>
							</tr>
							<tr>
								<td className="mono">-</td>
								<td>Inclusive range</td>
								<td className="mono">0 9-17 * * *</td>
							</tr>
							<tr>
								<td className="mono">/</td>
								<td>Step within a range</td>
								<td className="mono">*/15 * * * *</td>
							</tr>
							<tr>
								<td className="mono">JAN–DEC</td>
								<td>Month names</td>
								<td className="mono">0 0 1 JAN *</td>
							</tr>
							<tr>
								<td className="mono">SUN–SAT</td>
								<td>Weekday names (0 and 7 are Sunday)</td>
								<td className="mono">0 9 * * MON-FRI</td>
							</tr>
							<tr>
								<td className="mono">@daily</td>
								<td>Macro: @hourly, @daily/@midnight, @weekly, @monthly, @yearly/@annually</td>
								<td className="mono">@weekly</td>
							</tr>
						</tbody>
					</table>
				</div>
			</Panel>

			<Hint>
				Fields are minute (0–59), hour (0–23), day of month (1–31), month (1–12 or names), and day of week (0–7 or
				names). When both day fields are restricted, either one may match.
			</Hint>
		</>
	);
}
