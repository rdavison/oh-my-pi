import { RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, CopyButton, ErrorBox, Field, Panel, Stat, Toggle } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface PasswordState {
	length: number;
	lowercase: boolean;
	uppercase: boolean;
	numbers: boolean;
	symbols: boolean;
	excludeAmbiguous: boolean;
}

const INITIAL: PasswordState = {
	length: 20,
	lowercase: true,
	uppercase: true,
	numbers: true,
	symbols: true,
	excludeAmbiguous: false,
};

const SETS = {
	lowercase: "abcdefghijklmnopqrstuvwxyz",
	uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
	numbers: "0123456789",
	symbols: "!@#$%^&*()-_=+[]{};:,.<>?",
} as const;

const AMBIGUOUS: Record<string, true> = { I: true, l: true, "1": true, O: true, "0": true, o: true };
const HISTORY_KEY = "utils:password-history";
const HISTORY_LIMIT = 10;

function selectedSets(state: PasswordState): string[] {
	const strip = (chars: string) =>
		state.excludeAmbiguous
			? Array.from(chars)
					.filter(char => !AMBIGUOUS[char])
					.join("")
			: chars;
	const sets: string[] = [];
	if (state.lowercase) sets.push(strip(SETS.lowercase));
	if (state.uppercase) sets.push(strip(SETS.uppercase));
	if (state.numbers) sets.push(strip(SETS.numbers));
	if (state.symbols) sets.push(strip(SETS.symbols));
	return sets.filter(set => set.length > 0);
}

function randomInt(max: number): number {
	const limit = Math.floor(0x1_0000_0000 / max) * max;
	const buffer = new Uint32Array(1);
	let value = 0;
	do {
		crypto.getRandomValues(buffer);
		value = buffer[0];
	} while (value >= limit);
	return value % max;
}

function generatePassword(state: PasswordState): string {
	const sets = selectedSets(state);
	if (sets.length === 0) return "";

	const length = Math.min(128, Math.max(8, Math.trunc(state.length)));
	const pool = sets.join("");
	const chars: string[] = [];
	sets.forEach(set => chars.push(set[randomInt(set.length)]));
	while (chars.length < length) chars.push(pool[randomInt(pool.length)]);

	for (let index = chars.length - 1; index > 0; index -= 1) {
		const swapIndex = randomInt(index + 1);
		const swap = chars[index];
		chars[index] = chars[swapIndex];
		chars[swapIndex] = swap;
	}
	return chars.join("");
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

export default function PasswordGenerator({ id }: ToolProps) {
	const [state, setState] = useShareState<PasswordState>(id, INITIAL);
	const [password, setPassword] = useState<string>(() => generatePassword(state));
	const [history, setHistory] = useState<string[]>(readHistory);
	const mounted = useRef(false);

	useEffect(() => {
		if (!mounted.current) {
			mounted.current = true;
			return;
		}
		setPassword(generatePassword(state));
	}, [state.length, state.lowercase, state.uppercase, state.numbers, state.symbols, state.excludeAmbiguous]);

	useEffect(() => {
		try {
			localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
		} catch {
			// History is a convenience; storage can be blocked or full.
		}
	}, [history]);

	const regenerate = () => {
		const next = generatePassword(state);
		setPassword(next);
		if (next) setHistory(current => [next, ...current].slice(0, HISTORY_LIMIT));
	};

	const sets = selectedSets(state);
	const pool = sets.join("");
	const length = Math.min(128, Math.max(8, Math.trunc(state.length)));
	const entropy = pool.length ? Math.round(length * Math.log2(pool.length)) : 0;
	const strength =
		entropy >= 100
			? "Excellent"
			: entropy >= 80
				? "Very strong"
				: entropy >= 60
					? "Strong"
					: entropy >= 40
						? "Fair"
						: "Weak";

	return (
		<>
			<div className="tool-actions">
				<Button variant="primary" onClick={regenerate}>
					<RefreshCw />
					Generate
				</Button>
				<CopyButton value={password} />
				<div className="spacer" />
				<span className="tiny faint">crypto.getRandomValues()</span>
			</div>

			<Panel title="Options">
				<div className="stack">
					<Field label={`Length — ${length} characters`}>
						<div className="row">
							<input
								type="range"
								min={8}
								max={128}
								value={length}
								onChange={event => {
									const next = Number(event.target.value);
									setState(current => ({ ...current, length: Math.min(128, Math.max(8, Math.trunc(next))) }));
								}}
								style={{ flex: 1, minWidth: 180 }}
								aria-label="Password length"
							/>
							<input
								className="input"
								type="number"
								min={8}
								max={128}
								value={length}
								onChange={event => {
									const next = Number(event.target.value);
									if (Number.isFinite(next)) {
										setState(current => ({
											...current,
											length: Math.min(128, Math.max(8, Math.trunc(next))),
										}));
									}
								}}
								style={{ width: 84 }}
								aria-label="Password length value"
							/>
						</div>
					</Field>

					<div className="grid-2">
						<Toggle
							checked={state.lowercase}
							onChange={lowercase => setState(current => ({ ...current, lowercase }))}
							label="Lowercase (a–z)"
						/>
						<Toggle
							checked={state.uppercase}
							onChange={uppercase => setState(current => ({ ...current, uppercase }))}
							label="Uppercase (A–Z)"
						/>
						<Toggle
							checked={state.numbers}
							onChange={numbers => setState(current => ({ ...current, numbers }))}
							label="Numbers (0–9)"
						/>
						<Toggle
							checked={state.symbols}
							onChange={symbols => setState(current => ({ ...current, symbols }))}
							label="Symbols (!@#$…)"
						/>
					</div>

					<Toggle
						checked={state.excludeAmbiguous}
						onChange={excludeAmbiguous => setState(current => ({ ...current, excludeAmbiguous }))}
						label="Exclude ambiguous characters (I, l, 1, O, 0, o)"
					/>
				</div>
			</Panel>

			{!pool && <ErrorBox>Select at least one character set to generate a password.</ErrorBox>}

			<Panel title="Password" right={<CopyButton value={password} size="sm" />}>
				<div className="mono break" style={{ fontSize: 18, lineHeight: 1.6, minHeight: 29 }}>
					{password || <span className="faint">No password available.</span>}
				</div>
			</Panel>

			<div className="result-grid">
				<Stat label="Entropy" value={`${entropy} bits`} />
				<Stat label="Strength" value={strength} />
				<Stat label="Length" value={`${length} characters`} />
				<Stat label="Character pool" value={`${pool.length} characters`} />
			</div>

			<Panel
				title="History"
				right={
					<Button variant="ghost" size="sm" onClick={() => setHistory([])} disabled={history.length === 0}>
						<Trash2 />
						Clear
					</Button>
				}
			>
				{history.length === 0 ? (
					<span className="faint small">Generated passwords are kept here (up to 10).</span>
				) : (
					<div style={{ display: "flex", flexDirection: "column", maxHeight: 180, overflow: "auto" }}>
						{history.map(value => (
							<div
								key={value}
								className="row-between"
								style={{ padding: "4px 0", borderBottom: "1px solid oklch(var(--border))" }}
							>
								<span className="mono break grow small">{value}</span>
								<CopyButton value={value} label="" size="sm" className="btn-ghost" />
							</div>
						))}
					</div>
				)}
			</Panel>
		</>
	);
}
