export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function byteLength(text: string): number {
	return new TextEncoder().encode(text).length;
}

export function percentSaved(before: number, after: number): string {
	if (before <= 0) return "0%";
	return `${Math.max(0, Math.round(((before - after) / before) * 100))}%`;
}

export function downloadText(filename: string, text: string, type = "text/plain"): void {
	const blob = new Blob([text], { type });
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	anchor.click();
	setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

export function downloadDataUrl(filename: string, url: string): void {
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	anchor.click();
}
