import { Eraser } from "lucide-react";
import { useMemo } from "react";
import { Button, CopyButton, ErrorBox, Field, ResultCard, Select } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface NumberBaseState {
	input: string;
	base: number;
	customBase: number;
}

const INITIAL: NumberBaseState = { input: "", base: 10, customBase: 36 };

const BASE_OPTIONS = Array.from({ length: 35 }, (_, index) => {
	const base = index + 2;
	const label =
		base === 2
			? "2 — Binary"
			: base === 8
				? "8 — Octal"
				: base === 10
					? "10 — Decimal"
					: base === 16
						? "16 — Hex"
						: `${base}`;
	return { value: String(base), label };
});

const FIXED_BASES = [2, 8, 10, 16];

function parseInBase(input: string, base: number): bigint {
	const trimmed = input.trim().replace(/_/g, "");
	if (!trimmed) throw new Error("Enter a number to convert.");
	let sign = 1n;
	let body = trimmed;
	if (body.startsWith("-") || body.startsWith("+")) {
		if (body.startsWith("-")) sign = -1n;
		body = body.slice(1);
	}
	if (!body) throw new Error("Enter digits after the sign.");
	const radix = BigInt(base);
	let value = 0n;
	for (const char of body.toLowerCase()) {
		const digit = Number.parseInt(char, 36);
		if (Number.isNaN(digit) || digit >= base) {
			throw new Error(
				`“${char}” is not a valid digit in base ${base}. Allowed digits are ${[...Array(base).keys()]
					.map(index => index.toString(36))
					.join(", ")}.`,
			);
		}
		value = value * radix + BigInt(digit);
	}
	return sign * value;
}

export default function NumberBaseConverter({ id }: ToolProps) {
	const [state, setState] = useShareState<NumberBaseState>(id, INITIAL);

	const result = useMemo(() => {
		if (!state.input.trim()) return { value: null, error: null };
		try {
			return { value: parseInBase(state.input, state.base), error: null };
		} catch (cause) {
			return { value: null, error: cause instanceof Error ? cause.message : String(cause) };
		}
	}, [state.input, state.base]);

	const bases = [...FIXED_BASES, state.customBase];
	const labels: Record<number, string> = {
		2: "Binary (base 2)",
		8: "Octal (base 8)",
		10: "Decimal (base 10)",
		16: "Hexadecimal (base 16)",
	};

	return (
		<>
			<div className="tool-actions">
				<Field label="Input base">
					<Select
						value={String(state.base)}
						onChange={value => setState({ ...state, base: Number(value) })}
						options={BASE_OPTIONS}
					/>
				</Field>
				<Field label="Custom output base">
					<Select
						value={String(state.customBase)}
						onChange={value => setState({ ...state, customBase: Number(value) })}
						options={BASE_OPTIONS.map(option => ({ value: option.value, label: option.value }))}
					/>
				</Field>
				<div className="spacer" />
				<CopyButton value={result.value === null ? "" : result.value.toString(state.base)} label="Copy input" />
				<Button variant="ghost" onClick={() => setState({ ...state, input: "" })}>
					<Eraser />
					Clear
				</Button>
			</div>

			<div className="editor">
				<div className="status-bar">
					<span>Base {state.base} input</span>
					<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
						{result.value !== null && (
							<span className="status-ok">
								<span className="dot" />
								Valid
							</span>
						)}
						{result.error && <span className="status-err">Invalid</span>}
						<span>{state.input.length} chars</span>
					</span>
				</div>
				<input
					className="input"
					value={state.input}
					onChange={event => setState({ ...state, input: event.target.value })}
					placeholder={`Enter a base ${state.base} number…`}
					aria-label={`Number in base ${state.base}`}
					style={{ height: 56, padding: "0 14px", border: 0, fontFamily: "var(--font-mono)", fontSize: 18 }}
					spellCheck={false}
				/>
			</div>

			{result.error && <ErrorBox>{result.error}</ErrorBox>}

			{result.value === null ? (
				<p className="hint">
					Enter a number and pick its base to see it in binary, octal, decimal, hex, and any base up to 36.
				</p>
			) : (
				<div className="result-grid">
					{bases.map((base, index) => (
						<ResultCard
							key={`${base}-${index}`}
							label={labels[base] ?? `Base ${base}${base === state.customBase ? " (custom)" : ""}`}
							value={result.value!.toString(base)}
						/>
					))}
				</div>
			)}
		</>
	);
}
