import { Eraser } from "lucide-react";
import { useMemo } from "react";
import { Button, CodeArea, ResultCard } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface StringCaseState {
	input: string;
}

const INITIAL: StringCaseState = { input: "" };

function splitWords(input: string): string[] {
	return input
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
		.replace(/([a-zA-Z])([0-9])/g, "$1 $2")
		.replace(/([0-9])([a-zA-Z])/g, "$1 $2")
		.split(/[^A-Za-z0-9]+/)
		.filter(Boolean)
		.map(word => word.toLowerCase());
}

function capitalize(word: string): string {
	return word.charAt(0).toUpperCase() + word.slice(1);
}

interface Cases {
	camel: string;
	pascal: string;
	snake: string;
	kebab: string;
	constant: string;
	title: string;
	sentence: string;
	lower: string;
	upper: string;
}

function convert(input: string): Cases {
	const words = splitWords(input);
	return {
		camel: words.map((word, index) => (index === 0 ? word : capitalize(word))).join(""),
		pascal: words.map(capitalize).join(""),
		snake: words.join("_"),
		kebab: words.join("-"),
		constant: words.join("_").toUpperCase(),
		title: words.map(capitalize).join(" "),
		sentence: words.length ? [capitalize(words[0]), ...words.slice(1)].join(" ") : "",
		lower: words.join(" "),
		upper: words.join(" ").toUpperCase(),
	};
}

export default function StringCaseConverter({ id }: ToolProps) {
	const [state, setState] = useShareState<StringCaseState>(id, INITIAL);
	const cases = useMemo(() => convert(state.input), [state.input]);
	const wordCount = useMemo(() => splitWords(state.input).length, [state.input]);

	const cards: { label: string; value: string }[] = [
		{ label: "camelCase", value: cases.camel },
		{ label: "PascalCase", value: cases.pascal },
		{ label: "snake_case", value: cases.snake },
		{ label: "kebab-case", value: cases.kebab },
		{ label: "CONSTANT_CASE", value: cases.constant },
		{ label: "Title Case", value: cases.title },
		{ label: "Sentence case", value: cases.sentence },
		{ label: "lower case", value: cases.lower },
		{ label: "UPPER CASE", value: cases.upper },
	];

	return (
		<>
			<div className="tool-actions">
				<Button variant="ghost" onClick={() => setState({ ...state, input: "" })} disabled={!state.input}>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				<span className="muted small">{wordCount} words</span>
			</div>

			<div className="editor" style={{ minHeight: 180 }}>
				<div className="status-bar">
					<span>Input text</span>
					<span>{state.input.length} chars</span>
				</div>
				<CodeArea
					value={state.input}
					onChange={input => setState({ ...state, input })}
					placeholder="myVariableName, some example text, XMLHttpRequest…"
					minHeight={140}
					wrap
					ariaLabel="Text to convert"
				/>
			</div>

			{wordCount === 0 ? (
				<p className="hint">Type some text to see camelCase, PascalCase, snake_case, kebab-case, and more.</p>
			) : (
				<div className="result-grid">
					{cards.map(card => (
						<ResultCard key={card.label} label={card.label} value={card.value} />
					))}
				</div>
			)}
		</>
	);
}
