import { Settings } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CATEGORY_BY_ID, LOCAL_SERVERS, TOOLS } from "../catalog";
import { navigate } from "../lib/router";

interface Entry {
	title: string;
	description: string;
	path: string;
	category: string;
	icon: typeof LOCAL_SERVERS.icon;
	haystack: string;
	rank: number;
}

const EXTRA: Entry[] = [
	{
		title: LOCAL_SERVERS.title,
		description: LOCAL_SERVERS.description,
		path: LOCAL_SERVERS.path,
		category: "Local",
		icon: LOCAL_SERVERS.icon,
		haystack: "local servers services ports dashboard omp relay 18803",
		rank: 1,
	},
	{
		title: "Settings",
		description: "Theme and browser-stored preferences.",
		path: "/settings",
		category: "Preferences",
		icon: Settings,
		haystack: "settings theme preferences clear data",
		rank: 1,
	},
];

const ENTRIES: Entry[] = [
	...TOOLS.map(tool => ({
		title: tool.title,
		description: tool.description,
		path: tool.path,
		category: CATEGORY_BY_ID.get(tool.category)?.label ?? tool.category,
		icon: tool.icon,
		haystack: `${tool.title} ${tool.description} ${(tool.keywords ?? []).join(" ")}`.toLowerCase(),
		rank: 0,
	})),
	...EXTRA,
];

export function SearchPalette({ onClose }: { onClose: () => void }) {
	const [query, setQuery] = useState("");
	const [active, setActive] = useState(0);
	const inputRef = useRef<HTMLInputElement>(null);
	const listRef = useRef<HTMLDivElement>(null);

	const results = useMemo(() => {
		const needle = query.trim().toLowerCase();
		if (!needle) return ENTRIES.slice(0, 12);
		return ENTRIES.filter(entry => entry.haystack.includes(needle))
			.map(entry => {
				const title = entry.title.toLowerCase();
				const score = title === needle ? 0 : title.startsWith(needle) ? 1 : title.includes(needle) ? 2 : 3;
				return { entry, score };
			})
			.sort((a, b) => a.score - b.score || a.entry.rank - b.entry.rank || a.entry.title.localeCompare(b.entry.title))
			.slice(0, 14)
			.map(({ entry }) => entry);
	}, [query]);

	useEffect(() => {
		inputRef.current?.focus();
	}, []);

	useEffect(() => {
		setActive(0);
	}, [query]);

	useEffect(() => {
		const element = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
		element?.scrollIntoView({ block: "nearest" });
	}, [active]);

	const choose = (entry: Entry | undefined) => {
		if (!entry) return;
		onClose();
		navigate(entry.path);
	};

	return (
		<div
			className="palette-backdrop"
			onMouseDown={event => {
				if (event.target === event.currentTarget) onClose();
			}}
		>
			<div className="palette" role="dialog" aria-modal="true" aria-label="Search tools">
				<input
					ref={inputRef}
					className="palette-input"
					placeholder="Search utilities…"
					value={query}
					onChange={event => setQuery(event.target.value)}
					onKeyDown={event => {
						if (event.key === "Escape") {
							event.preventDefault();
							onClose();
						} else if (event.key === "ArrowDown") {
							event.preventDefault();
							setActive(index => Math.min(index + 1, results.length - 1));
						} else if (event.key === "ArrowUp") {
							event.preventDefault();
							setActive(index => Math.max(index - 1, 0));
						} else if (event.key === "Enter") {
							event.preventDefault();
							choose(results[active]);
						}
					}}
				/>
				<div className="palette-list" ref={listRef}>
					{results.length === 0 ? (
						<div className="palette-empty">No tools match “{query}”.</div>
					) : (
						results.map((entry, index) => {
							const Icon = entry.icon;
							return (
								<button
									key={entry.path}
									type="button"
									className="palette-item"
									data-active={index === active}
									data-index={index}
									onMouseEnter={() => setActive(index)}
									onClick={() => choose(entry)}
								>
									<Icon />
									<span className="grow">
										<span style={{ display: "block" }}>{entry.title}</span>
										<span className="faint tiny" style={{ display: "block" }}>
											{entry.description}
										</span>
									</span>
									<span className="palette-cat">{entry.category}</span>
								</button>
							);
						})
					)}
				</div>
				<div className="palette-foot">
					<span>↑↓ navigate</span>
					<span>↵ open</span>
					<span>esc close</span>
				</div>
			</div>
		</div>
	);
}
