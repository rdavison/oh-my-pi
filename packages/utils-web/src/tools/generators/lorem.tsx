import { RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, CopyButton, Field, Panel, Segmented, Toggle } from "../../components/ui";
import { byteLength } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

type LoremUnit = "paragraphs" | "sentences" | "words";

interface LoremState {
	unit: LoremUnit;
	count: number;
	startWithLorem: boolean;
}

const WORDS =
	`lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua ut enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum`.split(
		" ",
	);

const INITIAL: LoremState = { unit: "paragraphs", count: 3, startWithLorem: true };

function buildSentence(forceLorem: boolean): string {
	const length = 8 + Math.floor(Math.random() * 9);
	const words = Array.from({ length }, () => WORDS[Math.floor(Math.random() * WORDS.length)]);
	if (forceLorem) {
		const opening = ["lorem", "ipsum", "dolor", "sit", "amet"];
		opening.forEach((word, index) => {
			words[index] = word;
		});
	}
	words[0] = words[0].charAt(0).toUpperCase() + words[0].slice(1);
	return `${words.join(" ")}.`;
}

function buildParagraph(forceLorem: boolean): string {
	const sentences = 3 + Math.floor(Math.random() * 3);
	return Array.from({ length: sentences }, (_, index) => buildSentence(forceLorem && index === 0)).join(" ");
}

function buildText(options: LoremState): string {
	const count = Math.min(100, Math.max(1, Math.trunc(options.count)));
	if (options.unit === "paragraphs") {
		return Array.from({ length: count }, (_, index) => buildParagraph(options.startWithLorem && index === 0)).join(
			"\n\n",
		);
	}
	if (options.unit === "sentences") {
		return Array.from({ length: count }, (_, index) => buildSentence(options.startWithLorem && index === 0)).join(
			" ",
		);
	}
	const words = Array.from({ length: count }, () => WORDS[Math.floor(Math.random() * WORDS.length)]);
	if (options.startWithLorem) {
		words[0] = "lorem";
		if (count > 1) words[1] = "ipsum";
	}
	words[0] = words[0].charAt(0).toUpperCase() + words[0].slice(1);
	return words.join(" ");
}

export default function LoremGenerator({ id }: ToolProps) {
	const [state, setState] = useShareState<LoremState>(id, INITIAL);
	const [output, setOutput] = useState<string>(() => buildText(state));
	const mounted = useRef(false);

	useEffect(() => {
		if (!mounted.current) {
			mounted.current = true;
			return;
		}
		setOutput(buildText(state));
	}, [state.unit, state.count, state.startWithLorem]);

	const words = output.trim() ? output.trim().split(/\s+/).length : 0;

	return (
		<>
			<div className="tool-actions">
				<Button variant="primary" onClick={() => setOutput(buildText(state))}>
					<RefreshCw />
					Generate
				</Button>
				<CopyButton value={output} label="Copy text" disabled={!output} />
				<Toggle
					checked={state.startWithLorem}
					onChange={startWithLorem => setState(current => ({ ...current, startWithLorem }))}
					label='Start with "Lorem ipsum…"'
				/>
				<div className="spacer" />
				<Field label="Unit">
					<Segmented
						value={state.unit}
						onChange={unit => setState(current => ({ ...current, unit }))}
						options={[
							{ value: "paragraphs", label: "Paragraphs" },
							{ value: "sentences", label: "Sentences" },
							{ value: "words", label: "Words" },
						]}
						label="Lorem unit"
					/>
				</Field>
				<Field label="Amount">
					<input
						className="input"
						type="number"
						min={1}
						max={100}
						value={state.count}
						onChange={event => {
							const next = Number(event.target.value);
							if (Number.isFinite(next)) {
								setState(current => ({ ...current, count: Math.min(100, Math.max(1, Math.trunc(next))) }));
							}
						}}
						style={{ width: 84 }}
						aria-label="Amount of lorem text"
					/>
				</Field>
			</div>

			<Panel
				title="Output"
				right={
					<span className="tiny faint">
						{words} {words === 1 ? "word" : "words"} · {byteLength(output)} B
					</span>
				}
				flush
			>
				<div className="output" style={{ minHeight: 280, border: 0 }}>
					{output || <span className="faint">Press Generate to create placeholder text.</span>}
				</div>
			</Panel>
		</>
	);
}
