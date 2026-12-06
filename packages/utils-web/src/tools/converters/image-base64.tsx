import { Eraser, Image as ImageIcon, Upload } from "lucide-react";
import { useRef, useState } from "react";
import type { ChangeEvent, DragEvent, KeyboardEvent } from "react";
import { Button, CodeArea, CopyButton, ErrorBox, Hint, Panel, Stat, Toggle } from "../../components/ui";
import { byteLength, formatBytes } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface ImageOptions {
	includePrefix: boolean;
}

const INITIAL: ImageOptions = { includePrefix: true };

interface LoadedImage {
	dataUrl: string;
	base64: string;
	mime: string;
	name: string;
	size: number;
}

export default function ImageBase64Encoder({ id }: ToolProps) {
	const [options, setOptions] = useShareState<ImageOptions>(id, INITIAL);
	const [image, setImage] = useState<LoadedImage | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [dragging, setDragging] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);

	const handleFile = (file: File | undefined) => {
		if (!file) return;
		setError(null);
		if (!file.type.startsWith("image/")) {
			setImage(null);
			setError(
				`“${file.name}” is not an image file (${file.type || "unknown type"}). Choose a PNG, JPEG, GIF, WebP, or SVG.`,
			);
			return;
		}
		const reader = new FileReader();
		reader.onerror = () => {
			setImage(null);
			setError("Could not read that file. Try another image.");
		};
		reader.onload = () => {
			const result = typeof reader.result === "string" ? reader.result : "";
			const comma = result.indexOf(",");
			if (comma < 0) {
				setImage(null);
				setError("The browser returned an unexpected data URI for that file.");
				return;
			}
			setImage({
				dataUrl: result,
				base64: result.slice(comma + 1),
				mime: file.type,
				name: file.name,
				size: file.size,
			});
		};
		reader.readAsDataURL(file);
	};

	const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
		handleFile(event.target.files?.[0]);
		event.target.value = "";
	};

	const onDrop = (event: DragEvent<HTMLDivElement>) => {
		event.preventDefault();
		setDragging(false);
		handleFile(event.dataTransfer.files?.[0]);
	};

	const clear = () => {
		setImage(null);
		setError(null);
		if (inputRef.current) inputRef.current.value = "";
	};

	const output = image ? (options.includePrefix ? image.dataUrl : image.base64) : "";

	return (
		<>
			<div className="tool-actions">
				<Toggle
					checked={options.includePrefix}
					onChange={includePrefix => setOptions({ ...options, includePrefix })}
					label="Include data URI prefix"
				/>
				<CopyButton value={output} />
				<Button variant="ghost" onClick={clear} disabled={!image}>
					<Eraser />
					Clear
				</Button>
			</div>

			<input ref={inputRef} type="file" accept="image/*" onChange={onInputChange} style={{ display: "none" }} />

			<div
				role="button"
				tabIndex={0}
				aria-label="Drop an image here or click to choose one"
				onClick={() => inputRef.current?.click()}
				onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault();
						inputRef.current?.click();
					}
				}}
				onDragEnter={() => setDragging(true)}
				onDragOver={event => {
					event.preventDefault();
					setDragging(true);
				}}
				onDragLeave={() => setDragging(false)}
				onDrop={onDrop}
				style={{
					display: "flex",
					flexDirection: "column",
					alignItems: "center",
					gap: 8,
					padding: "30px 20px",
					border: `1px dashed ${dragging ? "oklch(var(--accent))" : "oklch(var(--input))"}`,
					background: dragging ? "oklch(var(--raised))" : "oklch(var(--surface))",
					cursor: "pointer",
					textAlign: "center",
				}}
			>
				<ImageIcon size={28} />
				<strong>Drop an image here</strong>
				<span className="muted small">or click to choose a file — PNG, JPEG, GIF, WebP, SVG</span>
				<Upload size={14} className="faint" />
			</div>

			{error && <ErrorBox>{error}</ErrorBox>}

			{image && (
				<>
					<div className="split">
						<Panel title="Preview" right={<span className="muted small">{image.mime}</span>}>
							<div
								style={{
									display: "flex",
									alignItems: "center",
									justifyContent: "center",
									minHeight: 240,
									padding: 12,
									background: "oklch(var(--background))",
								}}
							>
								<img
									src={image.dataUrl}
									alt={image.name}
									style={{ maxWidth: "100%", maxHeight: 320, objectFit: "contain" }}
								/>
							</div>
						</Panel>
						<Panel title="Details">
							<div className="result-grid">
								<Stat label="File" value={<span className="break">{image.name}</span>} />
								<Stat label="MIME type" value={image.mime || "unknown"} />
								<Stat label="Original size" value={formatBytes(image.size)} />
								<Stat label="Encoded size" value={formatBytes(byteLength(output))} />
							</div>
						</Panel>
					</div>

					<Panel
						title={options.includePrefix ? "Data URI" : "Base64 payload"}
						right={<CopyButton value={output} label="Copy" size="sm" />}
						flush
					>
						<CodeArea
							value={output}
							onChange={() => undefined}
							readOnly
							minHeight={220}
							wrap
							ariaLabel="Base64 image output"
						/>
					</Panel>
				</>
			)}

			<Hint>
				Image data stays in this browser tab. Only the options above are stored in the share link, so large data
				URIs never end up in the URL.
			</Hint>
		</>
	);
}
