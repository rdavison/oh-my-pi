import { Button, CodeArea, CopyButton, Stat } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface StatsState {
	text: string;
}

const INITIAL: StatsState = { text: "" };

interface TextStats {
	characters: number;
	charactersNoSpaces: number;
	words: number;
	sentences: number;
	lines: number;
	paragraphs: number;
	reading: string;
	speaking: string;
}

function duration(words: number, wordsPerMinute: number): string {
	if (words === 0) return "0 sec";
	const seconds = Math.ceil((words / wordsPerMinute) * 60);
	const minutes = Math.floor(seconds / 60);
	const rest = seconds % 60;
	return minutes > 0 ? `${minutes} min ${rest} sec` : `${rest} sec`;
}

function computeStats(text: string): TextStats {
	const trimmed = text.trim();
	const words = trimmed === "" ? 0 : trimmed.split(/\s+/).length;
	const sentences =
		trimmed === "" ? 0 : text.split(/(?<=[.!?…])\s+/).filter(sentence => sentence.trim().length > 0).length;

	return {
		characters: text.length,
		charactersNoSpaces: text.replace(/\s/g, "").length,
		words,
		sentences,
		lines: text === "" ? 0 : text.split(/\r\n|\r|\n/).length,
		paragraphs: trimmed === "" ? 0 : text.split(/\n\s*\n/).filter(paragraph => paragraph.trim().length > 0).length,
		reading: duration(words, 200),
		speaking: duration(words, 130),
	};
}

export default function TextStatistics({ id }: ToolProps) {
	const [state, setState] = useShareState<StatsState>(id, INITIAL);
	const stats = computeStats(state.text);

	const summary = [
		`Characters: ${stats.characters}`,
		`Characters (no spaces): ${stats.charactersNoSpaces}`,
		`Words: ${stats.words}`,
		`Sentences: ${stats.sentences}`,
		`Lines: ${stats.lines}`,
		`Paragraphs: ${stats.paragraphs}`,
		`Reading time (200 wpm): ${stats.reading}`,
		`Speaking time (130 wpm): ${stats.speaking}`,
	].join("\n");

	return (
		<>
			<div className="tool-actions">
				<CopyButton value={summary} label="Copy summary" disabled={!state.text} />
				<Button variant="ghost" onClick={() => setState({ text: "" })} disabled={!state.text}>
					Clear
				</Button>
				<div className="spacer" />
				<span className="chip">{stats.words.toLocaleString()} words</span>
				<span className="chip">{stats.characters.toLocaleString()} chars</span>
			</div>

			<div className="editor" style={{ minHeight: 340 }}>
				<div className="status-bar">
					<span>text/plain</span>
					<span>
						{stats.lines.toLocaleString()} lines · {stats.paragraphs.toLocaleString()} paragraphs
					</span>
				</div>
				<CodeArea
					value={state.text}
					onChange={text => setState({ text })}
					placeholder="Paste or type text to count characters, words, sentences, and reading time"
					minHeight={304}
					wrap
					spellCheck
					ariaLabel="Text to analyze"
				/>
			</div>

			<div className="result-grid">
				<Stat label="Characters" value={stats.characters.toLocaleString()} />
				<Stat label="Characters (no spaces)" value={stats.charactersNoSpaces.toLocaleString()} />
				<Stat label="Words" value={stats.words.toLocaleString()} />
				<Stat label="Sentences" value={stats.sentences.toLocaleString()} />
				<Stat label="Lines" value={stats.lines.toLocaleString()} />
				<Stat label="Paragraphs" value={stats.paragraphs.toLocaleString()} />
				<Stat label="Reading time (200 wpm)" value={stats.reading} />
				<Stat label="Speaking time (130 wpm)" value={stats.speaking} />
			</div>
		</>
	);
}
