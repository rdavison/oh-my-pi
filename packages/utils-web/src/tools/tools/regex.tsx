import type { ReactNode } from "react";
import { useMemo } from "react";
import { Button, CodeArea, CopyButton, ErrorBox, Field, Hint, Panel, Toggle } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface RegexState {
	pattern: string;
	flags: string;
	test: string;
	replacement: string;
}

const INITIAL: RegexState = {
	pattern: "(\\w+)@(\\w+)\\.\\w+",
	flags: "g",
	test: "Contact support@example.com or sales@ahh.bet for help.",
	replacement: "$1 [at] $2",
};

const FLAG_ORDER = "gimsuy";

const FLAG_OPTIONS: { flag: string; label: string }[] = [
	{ flag: "g", label: "global" },
	{ flag: "i", label: "ignore case" },
	{ flag: "m", label: "multiline" },
	{ flag: "s", label: "dot all" },
	{ flag: "u", label: "unicode" },
	{ flag: "y", label: "sticky" },
];

const MAX_MATCHES = 500;

interface MatchInfo {
	index: number;
	value: string;
	groups: (string | undefined)[];
}

interface RegexResult {
	error: string | null;
	matches: MatchInfo[];
	truncated: boolean;
}

function collectMatches(pattern: string, flags: string, text: string): RegexResult {
	const known = [...new Set(flags.split(""))].filter(flag => FLAG_ORDER.includes(flag)).join("");
	const scanFlags = known.includes("g") ? known : `${known}g`;
	let regex: RegExp;
	try {
		regex = new RegExp(pattern, scanFlags);
	} catch (cause) {
		return { error: cause instanceof Error ? cause.message : String(cause), matches: [], truncated: false };
	}

	const matches: MatchInfo[] = [];
	let match: RegExpExecArray | null;
	let guard = 0;
	while ((match = regex.exec(text)) !== null) {
		matches.push({ index: match.index, value: match[0], groups: match.slice(1) });
		if (match[0] === "") {
			regex.lastIndex += 1;
			if (regex.lastIndex > text.length) break;
		}
		guard += 1;
		if (guard >= MAX_MATCHES) return { error: null, matches, truncated: true };
	}
	return { error: null, matches, truncated: false };
}

function HighlightedText({ text, matches }: { text: string; matches: MatchInfo[] }) {
	const nodes: ReactNode[] = [];
	let cursor = 0;
	for (let index = 0; index < matches.length; index += 1) {
		const match = matches[index];
		if (match.value.length === 0 || match.index < cursor) continue;
		if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
		nodes.push(
			<mark
				key={`match-${index}`}
				style={{
					background: "oklch(var(--accent) / 0.08)",
					boxShadow: "inset 0 -1px 0 oklch(var(--accent) / 0.55)",
					color: "inherit",
					padding: "1px 0",
				}}
			>
				{text.slice(match.index, match.index + match.value.length)}
			</mark>,
		);
		cursor = match.index + match.value.length;
	}
	if (cursor < text.length) nodes.push(text.slice(cursor));
	return <>{nodes}</>;
}

export default function RegexTester({ id }: ToolProps) {
	const [state, setState] = useShareState<RegexState>(id, INITIAL);
	const hasPattern = state.pattern.length > 0;

	const result = useMemo(() => {
		if (!hasPattern) return { error: null, matches: [], truncated: false };
		return collectMatches(state.pattern, state.flags, state.test);
	}, [hasPattern, state.pattern, state.flags, state.test]);

	const replacement = useMemo(() => {
		if (!hasPattern || result.error) return null;
		const flags = [...new Set(state.flags.split(""))].filter(flag => FLAG_ORDER.includes(flag)).join("");
		try {
			return state.test.replace(new RegExp(state.pattern, flags), state.replacement);
		} catch {
			return null;
		}
	}, [hasPattern, result.error, state.pattern, state.flags, state.test, state.replacement]);

	const literal = `/${state.pattern}/${state.flags}`;

	const toggleFlag = (flag: string, enabled: boolean) => {
		const next = enabled
			? FLAG_ORDER.split("")
					.filter(candidate => candidate === flag || state.flags.includes(candidate))
					.join("")
			: state.flags
					.split("")
					.filter(candidate => candidate !== flag)
					.join("");
		setState({ ...state, flags: next });
	};

	return (
		<>
			<div className="tool-actions">
				<CopyButton value={literal} label="Copy regex" disabled={!hasPattern} />
				<Button variant="ghost" onClick={() => setState({ ...state, pattern: "", test: "", replacement: "" })}>
					Clear
				</Button>
				<div className="spacer" />
				{hasPattern && !result.error && (
					<span className={result.matches.length > 0 ? "chip chip-accent" : "chip"}>
						{result.matches.length} {result.matches.length === 1 ? "match" : "matches"}
						{result.truncated ? "+" : ""}
					</span>
				)}
			</div>

			<div className="grid-2" style={{ alignItems: "start" }}>
				<Field
					label="Pattern"
					hint={
						<>
							JavaScript regular expression without the surrounding slashes. Use{" "}
							<code className="mono">(…)</code> for capture groups.
						</>
					}
				>
					<input
						className="input mono"
						value={state.pattern}
						onChange={event => setState({ ...state, pattern: event.target.value })}
						placeholder="(\\w+)@(\\w+)\\.\\w+"
						spellCheck={false}
						aria-label="Regular expression pattern"
					/>
				</Field>
				<Field label="Flags" hint={`Literal: ${literal}`}>
					<div className="row" style={{ gap: 14, paddingTop: 4 }}>
						{FLAG_OPTIONS.map(option => (
							<Toggle
								key={option.flag}
								checked={state.flags.includes(option.flag)}
								onChange={enabled => toggleFlag(option.flag, enabled)}
								label={
									<span>
										<code className="mono">{option.flag}</code>{" "}
										<span className="muted tiny">{option.label}</span>
									</span>
								}
							/>
						))}
					</div>
				</Field>
			</div>

			{result.error && <ErrorBox>{result.error}</ErrorBox>}

			<div className="split">
				<div className="editor" style={{ minHeight: 280 }}>
					<div className="status-bar">
						<span>Test string</span>
						<span>
							{state.test.length} chars · {state.test === "" ? 0 : state.test.split(/\r\n|\r|\n/).length} lines
						</span>
					</div>
					<CodeArea
						value={state.test}
						onChange={test => setState({ ...state, test })}
						placeholder="Paste text to test against the pattern"
						minHeight={244}
						wrap
						ariaLabel="Test string"
					/>
				</div>

				<Panel title="Highlighted matches" right={<span className="normal">Live preview</span>}>
					<div className="output" style={{ minHeight: 244, whiteSpace: "pre-wrap" }}>
						{hasPattern && !result.error ? (
							state.test ? (
								<HighlightedText text={state.test} matches={result.matches} />
							) : (
								<span className="faint">The test string is empty.</span>
							)
						) : (
							<span className="faint">
								{result.error ? "Fix the pattern to preview matches." : "Enter a pattern to preview matches."}
							</span>
						)}
					</div>
				</Panel>
			</div>

			{result.truncated && <Hint>Showing the first {MAX_MATCHES} matches. Narrow the pattern to see the rest.</Hint>}

			{hasPattern && !result.error && (
				<Panel title="Match list" right={<span className="normal">{result.matches.length} found</span>} flush>
					{result.matches.length === 0 ? (
						<div className="panel-body faint">No matches in the test string.</div>
					) : (
						<div style={{ overflowX: "auto" }}>
							<table className="table">
								<thead>
									<tr>
										<th>#</th>
										<th>Index</th>
										<th>Match</th>
										<th>Capture groups</th>
									</tr>
								</thead>
								<tbody>
									{result.matches.map((match, index) => (
										<tr key={`${match.index}-${index}`}>
											<td className="mono">{index + 1}</td>
											<td className="mono">{match.index}</td>
											<td className="mono break">
												{match.value === "" ? <span className="faint">(empty)</span> : match.value}
											</td>
											<td className="mono small">
												{match.groups.length === 0 ? (
													<span className="faint">—</span>
												) : (
													match.groups.map((group, groupIndex) => (
														<div key={groupIndex} className="break">
															${groupIndex + 1} ={" "}
															{group === undefined ? (
																<span className="faint">undefined</span>
															) : group === "" ? (
																<span className="faint">(empty)</span>
															) : (
																group
															)}
														</div>
													))
												)}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
				</Panel>
			)}

			<Panel title="Replacement" right={<CopyButton value={replacement ?? ""} label="Copy result" size="sm" />}>
				<Field label="Replacement string" hint="Use $1, $2, … for capture groups and $& for the whole match.">
					<input
						className="input mono"
						value={state.replacement}
						onChange={event => setState({ ...state, replacement: event.target.value })}
						placeholder="$1 [at] $2"
						spellCheck={false}
						aria-label="Replacement string"
					/>
				</Field>
				<div className="output" style={{ minHeight: 96, whiteSpace: "pre-wrap" }}>
					{replacement !== null ? (
						replacement || <span className="faint">(empty result)</span>
					) : (
						<span className="faint">A valid pattern is required to preview the replacement.</span>
					)}
				</div>
				<Hint>
					Replacement preview uses your selected flags. With <code className="mono">g</code> off, only the first
					match is replaced.
				</Hint>
			</Panel>
		</>
	);
}
