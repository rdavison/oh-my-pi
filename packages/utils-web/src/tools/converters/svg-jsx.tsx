import { Eraser } from "lucide-react";
import { useMemo } from "react";
import { Button, CodeArea, CopyButton, ErrorBox, Field, Toggle } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface SvgJsxState {
	input: string;
	componentName: string;
	typescript: boolean;
}

const INITIAL: SvgJsxState = { input: "", componentName: "Icon", typescript: true };

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon" aria-hidden="true">
  <circle cx="12" cy="12" r="10" />
  <path d="M12 8v4l3 3" />
</svg>`;

const CAMEL_TAGS: Record<string, string> = {};
for (const tag of [
	"altGlyph",
	"altGlyphDef",
	"altGlyphItem",
	"animateColor",
	"animateMotion",
	"animateTransform",
	"clipPath",
	"colorProfile",
	"feBlend",
	"feColorMatrix",
	"feComponentTransfer",
	"feComposite",
	"feConvolveMatrix",
	"feDiffuseLighting",
	"feDisplacementMap",
	"feDistantLight",
	"feDropShadow",
	"feFlood",
	"feFuncA",
	"feFuncB",
	"feFuncG",
	"feFuncR",
	"feGaussianBlur",
	"feImage",
	"feMerge",
	"feMergeNode",
	"feMorphology",
	"feOffset",
	"fePointLight",
	"feSpecularLighting",
	"feSpotLight",
	"feTile",
	"feTurbulence",
	"foreignObject",
	"glyphRef",
	"linearGradient",
	"radialGradient",
	"textPath",
]) {
	CAMEL_TAGS[tag.toLowerCase()] = tag;
}

const EVENT_NAMES: Record<string, string> = {
	onclick: "onClick",
	ondblclick: "onDoubleClick",
	ondoubleclick: "onDoubleClick",
	onmousedown: "onMouseDown",
	onmouseup: "onMouseUp",
	onmousemove: "onMouseMove",
	onmouseover: "onMouseOver",
	onmouseout: "onMouseOut",
	onmouseenter: "onMouseEnter",
	onmouseleave: "onMouseLeave",
	onkeydown: "onKeyDown",
	onkeyup: "onKeyUp",
	onkeypress: "onKeyPress",
	onfocus: "onFocus",
	onblur: "onBlur",
	onload: "onLoad",
	onerror: "onError",
	ontouchstart: "onTouchStart",
	ontouchend: "onTouchEnd",
	ontouchmove: "onTouchMove",
	onpointerdown: "onPointerDown",
	onpointerup: "onPointerUp",
	onpointermove: "onPointerMove",
	onpointerenter: "onPointerEnter",
	onpointerleave: "onPointerLeave",
	ondragstart: "onDragStart",
	ondragend: "onDragEnd",
	ondrag: "onDrag",
	ondrop: "onDrop",
	onwheel: "onWheel",
	onscroll: "onScroll",
	oncontextmenu: "onContextMenu",
	onanimationstart: "onAnimationStart",
	onanimationend: "onAnimationEnd",
	ontransitionend: "onTransitionEnd",
};

function words(value: string): string[] {
	return value
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.split(/[^A-Za-z0-9]+/)
		.filter(Boolean);
}

function componentName(value: string): string {
	const name =
		words(value)
			.map(part => part.charAt(0).toUpperCase() + part.slice(1))
			.join("") || "Icon";
	return /^[0-9]/.test(name) ? `Svg${name}` : name;
}

function camelize(value: string): string {
	return value
		.split(/[-:]/)
		.filter(Boolean)
		.map((part, index) => (index === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
		.join("");
}

function jsxAttributeName(name: string): string {
	const lower = name.toLowerCase();
	if (lower === "class") return "className";
	if (lower === "for") return "htmlFor";
	if (lower.startsWith("aria-") || lower.startsWith("data-")) return lower;
	const event = EVENT_NAMES[lower];
	if (event) return event;
	if (lower.startsWith("on") && lower.length > 2) {
		const rest = lower.slice(2);
		return `on${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
	}
	if (!name.includes("-") && !name.includes(":")) return name;
	return camelize(name);
}

function cssProperty(property: string): string {
	if (property.startsWith("--")) return JSON.stringify(property);
	const camel = camelize(property);
	return property.startsWith("-") ? camel.charAt(0).toUpperCase() + camel.slice(1) : camel;
}

function styleObject(value: string): string {
	const entries: string[] = [];
	for (const declaration of value.split(";")) {
		const trimmed = declaration.trim();
		if (!trimmed) continue;
		const colon = trimmed.indexOf(":");
		if (colon <= 0) throw new Error(`Invalid inline style declaration: “${trimmed}”.`);
		const property = trimmed.slice(0, colon).trim();
		const cssValue = trimmed.slice(colon + 1).trim();
		entries.push(`${cssProperty(property)}: ${JSON.stringify(cssValue)}`);
	}
	return entries.length ? `{{ ${entries.join(", ")} }}` : "{}";
}

function attributeToJsx(name: string, value: string): string {
	const jsxName = jsxAttributeName(name);
	if (jsxName === "style") return `style=${styleObject(value)}`;
	if (/^on[A-Z]/.test(jsxName)) {
		const code = value.trim();
		return code ? `${jsxName}={() => { ${code} }}` : `${jsxName}={() => undefined}`;
	}
	if (/[&<>"\n\r]/.test(value)) return `${jsxName}={${JSON.stringify(value)}}`;
	return `${jsxName}="${value}"`;
}

function textToJsx(text: string): string {
	const normalized = text.replace(/\s+/g, " ").trim();
	return /[{}<>]/.test(normalized) ? `{${JSON.stringify(normalized)}}` : normalized;
}

function elementToJsx(element: Element, depth: number, root: boolean): string {
	const indent = "  ".repeat(depth);
	const childIndent = "  ".repeat(depth + 1);
	const rawTag = element.localName || element.tagName;
	const tag = CAMEL_TAGS[rawTag.toLowerCase()] ?? rawTag;
	const attributes: string[] = [];
	if (root) attributes.push("{...props}");
	for (const attribute of Array.from(element.attributes)) {
		attributes.push(attributeToJsx(attribute.name, attribute.value));
	}

	const children: string[] = [];
	for (const node of Array.from(element.childNodes)) {
		if (node.nodeType === Node.ELEMENT_NODE) {
			children.push(elementToJsx(node as Element, depth + 1, false));
		} else if (node.nodeType === Node.TEXT_NODE || node.nodeType === Node.CDATA_SECTION_NODE) {
			const text = textToJsx(node.textContent ?? "");
			if (text) children.push(`${childIndent}${text}`);
		} else if (node.nodeType === Node.COMMENT_NODE) {
			const comment = (node.textContent ?? "").replace(/\*\//g, "* /").replace(/\s+/g, " ").trim();
			if (comment) children.push(`${childIndent}{/* ${comment} */}`);
		}
	}

	const renderedAttributes = attributes.map(attribute => `${childIndent}${attribute}`).join("\n");
	if (children.length === 0) {
		if (attributes.length === 0) return `${indent}<${tag} />`;
		return `${indent}<${tag}\n${renderedAttributes}\n${indent}/>`;
	}
	if (attributes.length === 0) {
		return `${indent}<${tag}>\n${children.join("\n")}\n${indent}</${tag}>`;
	}
	return `${indent}<${tag}\n${renderedAttributes}\n${indent}>\n${children.join("\n")}\n${indent}</${tag}>`;
}

function convertSvg(input: string, requestedName: string, typescript: boolean): string {
	const parsed = new DOMParser().parseFromString(input, "image/svg+xml");
	const parseError = parsed.querySelector("parsererror");
	if (parseError) {
		const message = (parseError.textContent ?? "").replace(/\s+/g, " ").trim();
		throw new Error(`Invalid SVG markup: ${message || "the XML could not be parsed."}`);
	}
	const root = parsed.documentElement;
	if (!root || (root.localName || root.tagName).toLowerCase() !== "svg") {
		throw new Error("The input must contain an <svg> root element.");
	}

	const name = componentName(requestedName);
	const body = elementToJsx(root, 2, true);
	const importLine = typescript ? 'import type { SVGProps } from "react";\n\n' : "";
	const signature = typescript
		? `export default function ${name}(props: SVGProps<SVGSVGElement>) {`
		: `export default function ${name}(props) {`;
	return `${importLine}${signature}\n  return (\n${body}\n  );\n}\n`;
}

export default function SvgToJsx({ id }: ToolProps) {
	const [state, setState] = useShareState<SvgJsxState>(id, INITIAL);

	const result = useMemo(() => {
		if (!state.input.trim()) return { code: "", error: null };
		try {
			return { code: convertSvg(state.input, state.componentName, state.typescript), error: null };
		} catch (cause) {
			return { code: "", error: cause instanceof Error ? cause.message : String(cause) };
		}
	}, [state.input, state.componentName, state.typescript]);

	return (
		<>
			<div className="tool-actions">
				<CopyButton value={result.code} label="Copy JSX" />
				<Button onClick={() => setState({ ...state, input: SAMPLE_SVG })}>Sample</Button>
				<Button variant="ghost" onClick={() => setState({ ...state, input: "" })}>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				<Field label="Component name">
					<input
						className="input"
						value={state.componentName}
						onChange={event => setState({ ...state, componentName: event.target.value })}
						placeholder="Icon"
						aria-label="Component name"
						style={{ width: 160 }}
					/>
				</Field>
				<Toggle
					checked={state.typescript}
					onChange={typescript => setState({ ...state, typescript })}
					label="TypeScript"
				/>
			</div>

			<div className="split">
				<div className="editor" style={{ minHeight: 480 }}>
					<div className="status-bar">
						<span>image/svg+xml</span>
						<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
							{result.code && (
								<span className="status-ok">
									<span className="dot" />
									Valid
								</span>
							)}
							{result.error && <span className="status-err">Invalid</span>}
							<span>{state.input.length} chars</span>
						</span>
					</div>
					<CodeArea
						value={state.input}
						onChange={input => setState({ ...state, input })}
						placeholder={SAMPLE_SVG}
						minHeight={440}
						wrap
						ariaLabel="SVG source"
					/>
				</div>
				<div className="editor" style={{ minHeight: 480 }}>
					<div className="status-bar">
						<span>React component</span>
						<span>{result.code ? `${result.code.split("\n").length - 1} lines` : "—"}</span>
					</div>
					<CodeArea
						value={result.code}
						onChange={() => undefined}
						placeholder="Generated JSX appears here"
						minHeight={440}
						readOnly
						ariaLabel="Generated JSX"
					/>
				</div>
			</div>

			{result.error && <ErrorBox>{result.error}</ErrorBox>}
			{!state.input.trim() && (
				<p className="hint">
					Paste SVG markup to get an <code>export default function</code> component with camelCase attributes,
					style objects, and props spread onto the root element.
				</p>
			)}
		</>
	);
}
