import { Download, Eraser } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Button, CopyButton, ErrorBox, Field, Panel, Segmented, Select, Stat } from "../../components/ui";
import { byteLength, downloadDataUrl } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

type QrSize = "160" | "240" | "320" | "512";
type QrLevel = "L" | "M" | "Q" | "H";

interface QrState {
	text: string;
	size: QrSize;
	level: QrLevel;
}

const INITIAL: QrState = { text: "https://utils.ahh.bet", size: "320", level: "M" };

export default function QrCodeGenerator({ id }: ToolProps) {
	const [state, setState] = useShareState<QrState>(id, INITIAL);
	const [dataUrl, setDataUrl] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!state.text.trim()) {
			setDataUrl("");
			setBusy(false);
			setError("Enter text or a URL to generate a QR code.");
			return;
		}

		let cancelled = false;
		setBusy(true);
		setError(null);
		const timer = setTimeout(() => {
			QRCode.toDataURL(state.text, {
				width: Number(state.size),
				margin: 2,
				errorCorrectionLevel: state.level,
			})
				.then(url => {
					if (cancelled) return;
					setDataUrl(url);
					setBusy(false);
				})
				.catch((cause: unknown) => {
					if (cancelled) return;
					setDataUrl("");
					setError(cause instanceof Error ? cause.message : String(cause));
					setBusy(false);
				});
		}, 300);

		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
	}, [state.text, state.size, state.level]);

	const size = Number(state.size);

	return (
		<>
			<div className="tool-actions">
				<Button
					variant="primary"
					onClick={() => downloadDataUrl(`qr-code-${state.size}.png`, dataUrl)}
					disabled={!dataUrl}
				>
					<Download />
					Download PNG
				</Button>
				<CopyButton value={dataUrl} label="Copy data URL" disabled={!dataUrl} />
				<Button
					variant="ghost"
					onClick={() => setState(current => ({ ...current, text: "" }))}
					disabled={!state.text}
				>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				<Field label="Size">
					<Select
						value={state.size}
						onChange={next => setState(current => ({ ...current, size: next }))}
						options={[
							{ value: "160", label: "160 × 160" },
							{ value: "240", label: "240 × 240" },
							{ value: "320", label: "320 × 320" },
							{ value: "512", label: "512 × 512" },
						]}
						aria-label="QR code size"
					/>
				</Field>
				<Field label="Error correction">
					<Segmented
						value={state.level}
						onChange={next => setState(current => ({ ...current, level: next }))}
						options={[
							{ value: "L", label: "L" },
							{ value: "M", label: "M" },
							{ value: "Q", label: "Q" },
							{ value: "H", label: "H" },
						]}
						label="Error correction level"
					/>
				</Field>
			</div>

			<Field label="Text or URL">
				<textarea
					className="textarea"
					rows={3}
					value={state.text}
					onChange={event => setState(current => ({ ...current, text: event.target.value }))}
					placeholder="https://example.com"
					style={{ minHeight: 84 }}
				/>
			</Field>

			{error && <ErrorBox>{error}</ErrorBox>}

			<Panel
				title="Preview"
				right={
					<span className="tiny faint">
						{busy ? "Generating…" : `${state.size} × ${state.size} px · level ${state.level}`}
					</span>
				}
			>
				<div style={{ display: "grid", placeItems: "center", minHeight: 360, padding: 8, background: "#fff" }}>
					{dataUrl ? (
						<img
							src={dataUrl}
							alt="Generated QR code"
							width={size}
							height={size}
							style={{ maxWidth: "100%", height: "auto", imageRendering: "pixelated" }}
						/>
					) : (
						<span className="small" style={{ color: "#6b7280" }}>
							{busy ? "Generating QR code…" : "Enter text or a URL to generate a QR code."}
						</span>
					)}
				</div>
			</Panel>

			<div className="result-grid">
				<Stat label="Size" value={`${state.size} × ${state.size} px`} />
				<Stat label="Error correction" value={`Level ${state.level}`} />
				<Stat label="Payload" value={`${byteLength(state.text)} bytes`} />
			</div>
		</>
	);
}
