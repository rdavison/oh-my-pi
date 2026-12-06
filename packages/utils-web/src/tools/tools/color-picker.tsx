import { Button, CopyButton, ErrorBox, Field, Panel, ResultCard } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface ColorState {
	hex: string;
}

const INITIAL: ColorState = { hex: "#3b82f6" };

interface RGB {
	r: number;
	g: number;
	b: number;
}

interface HSL {
	h: number;
	s: number;
	l: number;
}

interface OKLCH {
	l: number;
	c: number;
	h: number;
}

function parseHex(raw: string): RGB | null {
	const value = raw.trim().replace(/^#/, "");
	if (!/^[0-9a-fA-F]+$/.test(value)) return null;
	if (value.length === 3) {
		return {
			r: Number.parseInt(value[0] + value[0], 16),
			g: Number.parseInt(value[1] + value[1], 16),
			b: Number.parseInt(value[2] + value[2], 16),
		};
	}
	if (value.length === 6) {
		return {
			r: Number.parseInt(value.slice(0, 2), 16),
			g: Number.parseInt(value.slice(2, 4), 16),
			b: Number.parseInt(value.slice(4, 6), 16),
		};
	}
	return null;
}

function toHsl({ r, g, b }: RGB): HSL {
	const rn = r / 255;
	const gn = g / 255;
	const bn = b / 255;
	const max = Math.max(rn, gn, bn);
	const min = Math.min(rn, gn, bn);
	const l = (max + min) / 2;
	let h = 0;
	let s = 0;
	if (max !== min) {
		const delta = max - min;
		s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
		if (max === rn) h = (gn - bn) / delta + (gn < bn ? 6 : 0);
		else if (max === gn) h = (bn - rn) / delta + 2;
		else h = (rn - gn) / delta + 4;
		h *= 60;
	}
	return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function toOklch({ r, g, b }: RGB): OKLCH {
	const linear = (channel: number) => {
		const c = channel / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};
	const lr = linear(r);
	const lg = linear(g);
	const lb = linear(b);

	const l = 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb;
	const m = 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb;
	const s = 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb;

	const lRoot = Math.cbrt(l);
	const mRoot = Math.cbrt(m);
	const sRoot = Math.cbrt(s);

	const L = 0.2104542553 * lRoot + 0.793617785 * mRoot - 0.0040720468 * sRoot;
	const a = 1.9779984951 * lRoot - 2.428592205 * mRoot + 0.4505937099 * sRoot;
	const B = 0.0259040371 * lRoot + 0.7827717662 * mRoot - 0.808675766 * sRoot;

	const c = Math.sqrt(a * a + B * B);
	let h = (Math.atan2(B, a) * 180) / Math.PI;
	if (h < 0) h += 360;
	if (c < 0.0001) h = 0;
	return { l: L, c, h };
}

function relativeLuminance({ r, g, b }: RGB): number {
	const channel = (value: number) => {
		const c = value / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export default function ColorPicker({ id }: ToolProps) {
	const [state, setState] = useShareState<ColorState>(id, INITIAL);
	const rgb = parseHex(state.hex);
	const hasInput = state.hex.trim().length > 0;
	const error = hasInput && !rgb ? "Enter a 3- or 6-digit hex color such as #3b82f6." : null;
	const hexNormalized = rgb ? `#${[rgb.r, rgb.g, rgb.b].map(v => v.toString(16).padStart(2, "0")).join("")}` : "";
	const hex = hexNormalized.toUpperCase();
	const hsl = rgb ? toHsl(rgb) : null;
	const oklch = rgb ? toOklch(rgb) : null;
	const rgbText = rgb ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})` : "";
	const hslText = hsl ? `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)` : "";
	const oklchText = oklch ? `oklch(${oklch.l.toFixed(3)} ${oklch.c.toFixed(3)} ${oklch.h.toFixed(1)})` : "";
	const previewInk = rgb && relativeLuminance(rgb) > 0.45 ? "#111111" : "#ffffff";

	return (
		<>
			<div className="tool-actions">
				<CopyButton value={hex} label="Copy HEX" disabled={!rgb} />
				<CopyButton value={rgbText} label="Copy RGB" disabled={!rgb} />
				<CopyButton value={hslText} label="Copy HSL" disabled={!rgb} />
				<CopyButton value={oklchText} label="Copy OKLCH" disabled={!rgb} />
				<div className="spacer" />
				<Button variant="ghost" onClick={() => setState({ hex: INITIAL.hex })}>
					Reset
				</Button>
			</div>

			<Panel title="Color" right={<span className="normal">{rgb ? hex : "No color selected"}</span>}>
				<div className="row" style={{ gap: 16, alignItems: "flex-end" }}>
					<Field label="Picker">
						<input
							type="color"
							value={hexNormalized || "#000000"}
							onChange={event => setState({ hex: event.target.value })}
							aria-label="Pick a color"
							style={{
								width: 64,
								height: 64,
								padding: 0,
								border: "1px solid oklch(var(--input))",
								background: "transparent",
								cursor: "pointer",
							}}
						/>
					</Field>
					<Field label="HEX" hint="Accepts 3 or 6 hexadecimal digits. The leading # is optional." className="grow">
						<input
							className="input mono"
							value={state.hex}
							onChange={event => setState({ hex: event.target.value })}
							placeholder="#3b82f6"
							spellCheck={false}
							aria-label="HEX color value"
						/>
					</Field>
					<div
						aria-label="Color preview"
						style={{
							display: "grid",
							placeItems: "center",
							width: 180,
							height: 64,
							flex: "none",
							border: "1px solid oklch(var(--border))",
							background: hexNormalized || "oklch(var(--raised))",
							color: previewInk,
							fontFamily: "var(--font-mono)",
							fontSize: 13,
						}}
					>
						{rgb ? hex : <span style={{ color: "oklch(var(--faint))" }}>Preview</span>}
					</div>
				</div>
			</Panel>

			{error && <ErrorBox>{error}</ErrorBox>}

			{rgb && hsl && oklch ? (
				<div className="result-grid">
					<ResultCard label="HEX" value={hex} />
					<ResultCard label="RGB" value={rgbText} />
					<ResultCard label="HSL" value={hslText} />
					<ResultCard label="OKLCH" value={oklchText} />
				</div>
			) : (
				!error && <p className="hint">Pick a color or enter a HEX value to see conversions.</p>
			)}

			{rgb && hsl && oklch && (
				<div className="grid-3">
					<div className="result-card">
						<div className="result-label">RGB channels</div>
						<div className="result-value">
							<span>
								R {rgb.r} · G {rgb.g} · B {rgb.b}
							</span>
						</div>
					</div>
					<div className="result-card">
						<div className="result-label">HSL components</div>
						<div className="result-value">
							<span>
								H {hsl.h}° · S {hsl.s}% · L {hsl.l}%
							</span>
						</div>
					</div>
					<div className="result-card">
						<div className="result-label">OKLCH components</div>
						<div className="result-value">
							<span>
								L {oklch.l.toFixed(3)} · C {oklch.c.toFixed(3)} · H {oklch.h.toFixed(1)}°
							</span>
						</div>
					</div>
				</div>
			)}
		</>
	);
}
