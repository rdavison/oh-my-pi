import {
	AlignLeft,
	ArrowLeftRight,
	Binary,
	CalendarClock,
	CaseSensitive,
	Clock,
	Code,
	Code2,
	Database,
	FileCode,
	FileJson,
	FileText,
	FileType2,
	Fingerprint,
	GitCompareArrows,
	Hash,
	Image,
	KeyRound,
	Link as LinkIcon,
	Mail,
	Minimize2,
	Network,
	Palette,
	QrCode,
	Quote,
	Regex,
	Server,
	TextCursorInput,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type CategoryId = "formatters" | "editors" | "converters" | "minifiers" | "generators" | "tools";

export interface CategoryMeta {
	id: CategoryId;
	label: string;
	title: string;
	blurb: string;
	path: string;
}

export interface ToolMeta {
	id: string;
	path: string;
	title: string;
	description: string;
	category: CategoryId;
	icon: LucideIcon;
	keywords?: string[];
}

export const CATEGORIES: CategoryMeta[] = [
	{
		id: "formatters",
		label: "Formatters",
		title: "Code Formatters & Beautifiers",
		blurb: "Format and validate JSON, JavaScript, HTML, SQL, and XML with consistent indentation.",
		path: "/utilities/formatters",
	},
	{
		id: "editors",
		label: "Editors",
		title: "Online Editors & Playgrounds",
		blurb: "Write HTML, JavaScript, and Markdown with a live preview, formatting, and shareable links.",
		path: "/utilities/editors",
	},
	{
		id: "converters",
		label: "Converters",
		title: "Converters & Encoders",
		blurb: "Convert between formats, encodings, and number bases without leaving the browser.",
		path: "/utilities/converters",
	},
	{
		id: "minifiers",
		label: "Minifiers",
		title: "Code Minifiers",
		blurb: "Shrink CSS, JavaScript, and HTML by stripping comments and whitespace, then compare the size.",
		path: "/utilities/minifiers",
	},
	{
		id: "generators",
		label: "Generators",
		title: "Generators",
		blurb: "Generate UUIDs, hashes, passwords, lorem ipsum, mailto links, and QR codes locally.",
		path: "/utilities/generators",
	},
	{
		id: "tools",
		label: "Tools",
		title: "Developer Tools",
		blurb: "Inspect, compare, and calculate: regex, cron, colors, subnets, diffs, and text statistics.",
		path: "/utilities/tools",
	},
];

export const TOOLS: ToolMeta[] = [
	{
		id: "formatters/json",
		path: "/utilities/formatters/json",
		title: "JSON Formatter",
		description:
			"Format, validate, and minify JSON online. Pretty-print with consistent indentation and see syntax errors as you type.",
		category: "formatters",
		icon: FileJson,
		keywords: ["json", "beautify", "validate", "minify", "pretty"],
	},
	{
		id: "formatters/javascript-formatter",
		path: "/utilities/formatters/javascript-formatter",
		title: "JavaScript Formatter",
		description:
			"Format and beautify JavaScript online. Turn minified or messy code into readable, consistently indented source.",
		category: "formatters",
		icon: FileCode,
		keywords: ["javascript", "js", "beautify", "prettier", "format"],
	},
	{
		id: "formatters/html",
		path: "/utilities/formatters/html",
		title: "HTML Formatter",
		description:
			"Format and beautify HTML online. Fix indentation and nesting in messy or minified markup and copy the clean result.",
		category: "formatters",
		icon: Code,
		keywords: ["html", "markup", "beautify", "format", "indent"],
	},
	{
		id: "formatters/sql",
		path: "/utilities/formatters/sql",
		title: "SQL Formatter",
		description:
			"Format and beautify SQL queries online. Indent clauses and uppercase keywords for MySQL, PostgreSQL, SQLite, and more.",
		category: "formatters",
		icon: Database,
		keywords: ["sql", "query", "mysql", "postgres", "sqlite", "format"],
	},
	{
		id: "formatters/xml",
		path: "/utilities/formatters/xml",
		title: "XML Formatter",
		description:
			"Format and beautify XML documents online. Indent nested elements and make minified XML easy to read.",
		category: "formatters",
		icon: Code,
		keywords: ["xml", "markup", "beautify", "format", "indent"],
	},
	{
		id: "editors/html",
		path: "/utilities/editors/html",
		title: "HTML Editor",
		description:
			"Write HTML, CSS, and inline scripts with a live preview that updates as you type. Format the markup and share it by link.",
		category: "editors",
		icon: Code,
		keywords: ["html", "editor", "preview", "playground", "css"],
	},
	{
		id: "editors/javascript",
		path: "/utilities/editors/javascript",
		title: "JavaScript Editor",
		description:
			"Write and run JavaScript in the browser. See console.log output, then format, copy, or share the code by link.",
		category: "editors",
		icon: FileCode,
		keywords: ["javascript", "editor", "run", "console", "playground"],
	},
	{
		id: "editors/markdown",
		path: "/utilities/editors/markdown",
		title: "Markdown Preview",
		description:
			"Write Markdown with a live rendered preview, including tables and syntax-highlighted code blocks. Share drafts by link.",
		category: "editors",
		icon: FileText,
		keywords: ["markdown", "md", "preview", "readme", "editor"],
	},
	{
		id: "converters/base64",
		path: "/utilities/converters/base64",
		title: "Base64 Converter",
		description: "Encode text to Base64 or decode Base64 back to text online. Handles UTF-8.",
		category: "converters",
		icon: Binary,
		keywords: ["base64", "encode", "decode", "utf-8", "btoa"],
	},
	{
		id: "converters/url-encode",
		path: "/utilities/converters/url-encode",
		title: "URL Encoder/Decoder",
		description:
			"Encode and decode URL components and query strings online. Percent-encode special characters or read encoded URLs.",
		category: "converters",
		icon: LinkIcon,
		keywords: ["url", "uri", "encode", "decode", "percent"],
	},
	{
		id: "converters/jwt",
		path: "/utilities/converters/jwt",
		title: "JWT Decoder",
		description: "Decode JSON Web Tokens to inspect the header, payload, and claims like expiry and issue time.",
		category: "converters",
		icon: KeyRound,
		keywords: ["jwt", "token", "decode", "claims", "auth"],
	},
	{
		id: "converters/timestamp",
		path: "/utilities/converters/timestamp",
		title: "Timestamp Converter",
		description:
			"Convert Unix timestamps to human-readable dates and dates back to epoch seconds or milliseconds, in local time and UTC.",
		category: "converters",
		icon: Clock,
		keywords: ["unix", "epoch", "timestamp", "date", "iso", "utc"],
	},
	{
		id: "converters/json-yaml",
		path: "/utilities/converters/json-yaml",
		title: "JSON ↔ YAML",
		description: "Convert JSON to YAML and YAML to JSON online. Validate the input and copy clean, indented output.",
		category: "converters",
		icon: ArrowLeftRight,
		keywords: ["json", "yaml", "yml", "convert"],
	},
	{
		id: "converters/number-base",
		path: "/utilities/converters/number-base",
		title: "Number Base Converter",
		description:
			"Convert numbers between decimal, hexadecimal, octal, and binary. Type in any base and see the others update.",
		category: "converters",
		icon: Binary,
		keywords: ["binary", "hex", "octal", "decimal", "base", "radix"],
	},
	{
		id: "converters/json-to-ts",
		path: "/utilities/converters/json-to-ts",
		title: "JSON to TypeScript",
		description:
			"Generate TypeScript interfaces from JSON. Paste a sample object and get typed interfaces for nested objects and arrays.",
		category: "converters",
		icon: FileType2,
		keywords: ["json", "typescript", "ts", "interface", "type"],
	},
	{
		id: "converters/escape",
		path: "/utilities/converters/escape",
		title: "String Escape/Unescape",
		description:
			"Escape and unescape strings for JSON, HTML, and URLs, including quotes, special characters, and entities.",
		category: "converters",
		icon: Quote,
		keywords: ["escape", "unescape", "json", "html", "url", "entities"],
	},
	{
		id: "converters/string-case",
		path: "/utilities/converters/string-case",
		title: "String Case Converter",
		description:
			"Convert text between camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, Title Case, and more.",
		category: "converters",
		icon: CaseSensitive,
		keywords: ["case", "camel", "pascal", "snake", "kebab", "title", "slug"],
	},
	{
		id: "converters/image-base64",
		path: "/utilities/converters/image-base64",
		title: "Image Base64 Encoder",
		description:
			"Convert images to Base64 data URIs for inline use in HTML and CSS. Drop a file and copy the encoded string.",
		category: "converters",
		icon: Image,
		keywords: ["image", "base64", "data uri", "png", "jpg", "svg"],
	},
	{
		id: "converters/json-toml",
		path: "/utilities/converters/json-toml",
		title: "JSON ↔ TOML",
		description:
			"Convert JSON to TOML and TOML to JSON online. Useful for config files like Cargo.toml and pyproject.toml.",
		category: "converters",
		icon: ArrowLeftRight,
		keywords: ["json", "toml", "cargo", "pyproject", "convert"],
	},
	{
		id: "converters/svg-jsx",
		path: "/utilities/converters/svg-jsx",
		title: "SVG to JSX",
		description:
			"Convert SVG markup to a React JSX component. Attributes are renamed to camelCase and inline styles become objects.",
		category: "converters",
		icon: Code2,
		keywords: ["svg", "jsx", "react", "component", "convert"],
	},
	{
		id: "minifiers/css",
		path: "/utilities/minifiers/css",
		title: "CSS Minifier",
		description:
			"Minify CSS online to reduce file size. Remove comments and whitespace and see how many bytes you save.",
		category: "minifiers",
		icon: Minimize2,
		keywords: ["css", "minify", "compress", "size"],
	},
	{
		id: "minifiers/javascript",
		path: "/utilities/minifiers/javascript",
		title: "JavaScript Minifier",
		description:
			"Minify JavaScript online to reduce bundle size. Remove comments and whitespace and compare the size before and after.",
		category: "minifiers",
		icon: Minimize2,
		keywords: ["javascript", "js", "minify", "compress", "terser"],
	},
	{
		id: "minifiers/html",
		path: "/utilities/minifiers/html",
		title: "HTML Minifier",
		description:
			"Minify HTML online to reduce page size. Strip comments and whitespace and see the size before and after.",
		category: "minifiers",
		icon: Minimize2,
		keywords: ["html", "minify", "compress", "whitespace"],
	},
	{
		id: "generators/uuid",
		path: "/utilities/generators/uuid",
		title: "UUID Generator",
		description:
			"Generate random version 4 UUIDs (GUIDs) with a cryptographically secure generator, with a history of recent values.",
		category: "generators",
		icon: Fingerprint,
		keywords: ["uuid", "guid", "v4", "random", "id"],
	},
	{
		id: "generators/hash",
		path: "/utilities/generators/hash",
		title: "Hash Generator",
		description: "Generate SHA-1, SHA-256, and SHA-512 hashes from text using the Web Crypto API.",
		category: "generators",
		icon: Hash,
		keywords: ["hash", "sha1", "sha256", "sha512", "digest", "checksum"],
	},
	{
		id: "generators/lorem",
		path: "/utilities/generators/lorem",
		title: "Lorem Ipsum Generator",
		description: "Generate lorem ipsum placeholder text by paragraphs, sentences, or words.",
		category: "generators",
		icon: AlignLeft,
		keywords: ["lorem", "ipsum", "placeholder", "dummy", "text"],
	},
	{
		id: "generators/mailto",
		path: "/utilities/generators/mailto",
		title: "MailTo Link Generator",
		description:
			"Compose an email with recipients, CC, BCC, subject, and body, then copy a correctly encoded mailto: link.",
		category: "generators",
		icon: Mail,
		keywords: ["mailto", "email", "link", "generator"],
	},
	{
		id: "generators/password",
		path: "/utilities/generators/password",
		title: "Password Generator",
		description:
			"Generate strong random passwords with a cryptographically secure generator. Choose length and character sets.",
		category: "generators",
		icon: KeyRound,
		keywords: ["password", "random", "secure", "generator", "entropy"],
	},
	{
		id: "generators/qrcode",
		path: "/utilities/generators/qrcode",
		title: "QR Code Generator",
		description: "Generate QR codes from text or URLs and download them as PNG images.",
		category: "generators",
		icon: QrCode,
		keywords: ["qr", "qrcode", "barcode", "png", "generator"],
	},
	{
		id: "tools/color-picker",
		path: "/utilities/tools/color-picker",
		title: "Color Picker",
		description: "Pick a color and convert between HEX, RGB, HSL, and OKLCH, then copy any format.",
		category: "tools",
		icon: Palette,
		keywords: ["color", "hex", "rgb", "hsl", "oklch", "picker"],
	},
	{
		id: "tools/cron",
		path: "/utilities/tools/cron",
		title: "Cron Expression Parser",
		description:
			"Parse cron expressions into plain English and see the next scheduled run times, with a quick syntax reference.",
		category: "tools",
		icon: CalendarClock,
		keywords: ["cron", "schedule", "parser", "expression", "next run"],
	},
	{
		id: "tools/regex",
		path: "/utilities/tools/regex",
		title: "Regex Tester",
		description: "Test JavaScript regular expressions with live match highlighting, capture groups, and flags.",
		category: "tools",
		icon: Regex,
		keywords: ["regex", "regexp", "test", "match", "capture"],
	},
	{
		id: "tools/diff",
		path: "/utilities/tools/diff",
		title: "Text Diff",
		description: "Compare two blocks of text and highlight the differences line by line.",
		category: "tools",
		icon: GitCompareArrows,
		keywords: ["diff", "compare", "text", "changes"],
	},
	{
		id: "tools/subnet",
		path: "/utilities/tools/subnet",
		title: "IPv4 Subnet Calculator",
		description:
			"Calculate IPv4 subnets from CIDR notation: network and broadcast address, netmask, usable host range, and host count.",
		category: "tools",
		icon: Network,
		keywords: ["ipv4", "subnet", "cidr", "netmask", "network"],
	},
	{
		id: "tools/text-stats",
		path: "/utilities/tools/text-stats",
		title: "Text Statistics",
		description: "Count characters, words, sentences, lines, and paragraphs, and estimate reading time for any text.",
		category: "tools",
		icon: TextCursorInput,
		keywords: ["text", "count", "words", "characters", "reading time"],
	},
];

export const CATEGORY_BY_ID = new Map(CATEGORIES.map(category => [category.id, category]));
export const TOOL_BY_ID = new Map(TOOLS.map(tool => [tool.id, tool]));
export const TOOL_BY_PATH = new Map(TOOLS.map(tool => [tool.path, tool]));

export function toolsInCategory(id: CategoryId): ToolMeta[] {
	return TOOLS.filter(tool => tool.category === id);
}

export function categoryOf(tool: ToolMeta): CategoryMeta {
	const category = CATEGORY_BY_ID.get(tool.category);
	if (!category) throw new Error(`Unknown category ${tool.category}`);
	return category;
}

export const LOCAL_SERVERS = {
	path: "/local-servers",
	title: "Local servers",
	description:
		"omp services and their child listeners, the collab relay, and this site — discovered live from ps and lsof.",
	icon: Server,
};
