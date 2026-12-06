import { Eraser } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, CodeArea, ErrorBox, Hint, ResultCard } from "../../components/ui";
import { byteLength } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface HashState {
	input: string;
}

const ALGORITHMS = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"] as const;
type Algorithm = (typeof ALGORITHMS)[number];
type Hashes = Record<Algorithm, string>;

const INITIAL: HashState = { input: "" };

export default function HashGenerator({ id }: ToolProps) {
	const [state, setState] = useShareState<HashState>(id, INITIAL);
	const [hashes, setHashes] = useState<Hashes | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		const text = state.input;
		if (!text) {
			setHashes(null);
			setError(null);
			setBusy(false);
			return;
		}

		let cancelled = false;
		setBusy(true);
		const timer = setTimeout(() => {
			const encoded = new TextEncoder().encode(text);
			const computed = {} as Hashes;
			Promise.all(
				ALGORITHMS.map(async algorithm => {
					const digest = await crypto.subtle.digest(algorithm, encoded);
					computed[algorithm] = Array.from(new Uint8Array(digest), byte =>
						byte.toString(16).padStart(2, "0"),
					).join("");
				}),
			)
				.then(() => {
					if (cancelled) return;
					setHashes(computed);
					setError(null);
					setBusy(false);
				})
				.catch((cause: unknown) => {
					if (cancelled) return;
					setHashes(null);
					setError(cause instanceof Error ? cause.message : String(cause));
					setBusy(false);
				});
		}, 200);

		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [state.input]);

	return (
		<>
			<div className="tool-actions">
				<Button
					variant="ghost"
					onClick={() => setState(current => ({ ...current, input: "" }))}
					disabled={!state.input}
				>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				<span className="tiny faint">Computed locally with the Web Crypto API</span>
			</div>

			<div className="editor" style={{ minHeight: 220 }}>
				<div className="status-bar">
					<span>text/plain</span>
					<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
						{busy && <span>Computing…</span>}
						{!busy && hashes && (
							<span className="status-ok">
								<span className="dot" />
								{ALGORITHMS.length} digests
							</span>
						)}
						<span>{byteLength(state.input)} B</span>
					</span>
				</div>
				<CodeArea
					value={state.input}
					onChange={input => setState(current => ({ ...current, input }))}
					placeholder="Type or paste text to hash…"
					minHeight={186}
					wrap
					ariaLabel="Text to hash"
				/>
			</div>

			{error && <ErrorBox>{error}</ErrorBox>}

			{!state.input && <Hint>Enter text above to compute SHA-1, SHA-256, SHA-384, and SHA-512 hashes.</Hint>}

			{hashes && (
				<div className="result-grid">
					{ALGORITHMS.map(algorithm => (
						<ResultCard key={algorithm} label={algorithm} value={hashes[algorithm]} />
					))}
				</div>
			)}
		</>
	);
}
