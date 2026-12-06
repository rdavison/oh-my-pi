import { ChevronUp, SquareTerminal } from "lucide-react";
import { useState } from "react";
import { clearConsole, useConsoleEntries } from "../lib/console";

export function ConsoleDock() {
	const [open, setOpen] = useState(false);
	const entries = useConsoleEntries();

	return (
		<section className="console" data-open={open} aria-label="Console">
			<button type="button" className="console-head" aria-expanded={open} onClick={() => setOpen(!open)}>
				<SquareTerminal />
				<span style={{ fontWeight: 500 }}>Console</span>
				{entries.length > 0 && <span className="console-count">{entries.length}</span>}
				<ChevronUp className="chevron" />
			</button>
			{open && (
				<div className="console-body">
					{entries.length === 0 ? (
						<div className="console-empty">No output yet</div>
					) : (
						<>
							<div style={{ display: "flex", justifyContent: "flex-end" }}>
								<button type="button" className="console-clear" onClick={clearConsole}>
									Clear
								</button>
							</div>
							{entries.map(entry => (
								<div className="console-entry" data-level={entry.level} key={entry.id}>
									<span className="at">
										{new Date(entry.at).toLocaleTimeString([], {
											hour12: false,
											hour: "2-digit",
											minute: "2-digit",
											second: "2-digit",
										})}
									</span>
									<span className="grow">{entry.text}</span>
								</div>
							))}
						</>
					)}
				</div>
			)}
		</section>
	);
}
