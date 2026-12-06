import { Check, Copy, Share2 } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { useRef, useState } from "react";
import { copyText } from "../lib/clipboard";

type ButtonVariant = "primary" | "secondary" | "ghost";
type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: ButtonVariant;
	size?: ButtonSize;
}

export function Button({ variant = "secondary", size = "md", className = "", type = "button", ...rest }: ButtonProps) {
	const classes = [
		"btn",
		variant === "primary" ? "btn-primary" : variant === "ghost" ? "btn-ghost" : "",
		size === "sm" ? "btn-sm" : size === "lg" ? "btn-lg" : "",
		className,
	]
		.filter(Boolean)
		.join(" ");
	return <button type={type} className={classes} {...rest} />;
}

export function CopyButton({
	value,
	label = "Copy",
	className = "",
	disabled,
	size = "md",
}: {
	value: string;
	label?: string;
	className?: string;
	disabled?: boolean;
	size?: ButtonSize;
}) {
	const [copied, setCopied] = useState(false);
	return (
		<Button
			size={size}
			className={className}
			disabled={disabled || !value}
			onClick={async () => {
				const ok = await copyText(value);
				if (ok) {
					setCopied(true);
					setTimeout(() => setCopied(false), 1_200);
				}
			}}
		>
			{copied ? <Check /> : <Copy />}
			{copied ? "Copied" : label}
		</Button>
	);
}

export function ShareLinkButton({ size = "sm" }: { size?: ButtonSize }) {
	const [copied, setCopied] = useState(false);
	return (
		<Button
			size={size}
			onClick={async () => {
				if (await copyText(window.location.href)) {
					setCopied(true);
					setTimeout(() => setCopied(false), 1_200);
				}
			}}
		>
			{copied ? <Check /> : <Share2 />}
			{copied ? "Link copied" : "Share link"}
		</Button>
	);
}

export function Panel({
	title,
	right,
	children,
	className = "",
	bodyClassName = "panel-body",
	flush = false,
}: {
	title?: ReactNode;
	right?: ReactNode;
	children: ReactNode;
	className?: string;
	bodyClassName?: string;
	flush?: boolean;
}) {
	return (
		<section className={`panel ${className}`}>
			{title !== undefined && (
				<div className="panel-head">
					{title}
					{right}
				</div>
			)}
			<div className={flush ? "panel-body tight" : bodyClassName}>{children}</div>
		</section>
	);
}

export function Field({
	label,
	hint,
	children,
	className = "",
}: {
	label?: ReactNode;
	hint?: ReactNode;
	children: ReactNode;
	className?: string;
}) {
	return (
		<div className={`field ${className}`}>
			{label !== undefined && <span className="field-label">{label}</span>}
			{children}
			{hint !== undefined && <span className="field-hint">{hint}</span>}
		</div>
	);
}

interface Option<T extends string> {
	value: T;
	label: string;
}

export function Select<T extends string>({
	value,
	onChange,
	options,
	className = "",
	...rest
}: {
	value: T;
	onChange: (value: T) => void;
	options: Option<T>[];
	className?: string;
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange" | "className">) {
	return (
		<select
			className={`select ${className}`}
			value={value}
			onChange={event => onChange(event.target.value as T)}
			{...rest}
		>
			{options.map(option => (
				<option key={option.value} value={option.value}>
					{option.label}
				</option>
			))}
		</select>
	);
}

export function Segmented<T extends string>({
	value,
	onChange,
	options,
	label,
}: {
	value: T;
	onChange: (value: T) => void;
	options: Option<T>[];
	label?: string;
}) {
	return (
		<div className="segmented" role="tablist" aria-label={label}>
			{options.map(option => (
				<button
					key={option.value}
					type="button"
					role="tab"
					aria-selected={value === option.value}
					className="segment"
					data-active={value === option.value}
					onClick={() => onChange(option.value)}
				>
					{option.label}
				</button>
			))}
		</div>
	);
}

export function Toggle({
	checked,
	onChange,
	label,
}: {
	checked: boolean;
	onChange: (checked: boolean) => void;
	label: ReactNode;
}) {
	return (
		<label className="checkbox-row">
			<input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} />
			{label}
		</label>
	);
}

interface CodeAreaProps {
	value: string;
	onChange: (value: string) => void;
	placeholder?: string;
	minHeight?: number | string;
	readOnly?: boolean;
	wrap?: boolean;
	className?: string;
	ariaLabel?: string;
	spellCheck?: boolean;
}

export function CodeArea({
	value,
	onChange,
	placeholder,
	minHeight = 220,
	readOnly = false,
	wrap = false,
	className = "",
	ariaLabel,
	spellCheck = false,
}: CodeAreaProps) {
	const ref = useRef<HTMLTextAreaElement>(null);

	return (
		<textarea
			ref={ref}
			className={`code-area ${className}`}
			value={value}
			placeholder={placeholder}
			readOnly={readOnly}
			spellCheck={spellCheck}
			aria-label={ariaLabel}
			wrap={wrap ? "soft" : "off"}
			style={{ minHeight, whiteSpace: wrap ? "pre-wrap" : "pre" }}
			onChange={event => onChange(event.target.value)}
			onKeyDown={event => {
				if (event.key !== "Tab" || readOnly) return;
				event.preventDefault();
				const area = event.currentTarget;
				const start = area.selectionStart;
				const end = area.selectionEnd;
				const next = `${value.slice(0, start)}\t${value.slice(end)}`;
				onChange(next);
				requestAnimationFrame(() => {
					area.selectionStart = area.selectionEnd = start + 1;
				});
			}}
		/>
	);
}

export function ErrorBox({ children }: { children: ReactNode }) {
	return <div className="error-box">{children}</div>;
}

export function OkBox({ children }: { children: ReactNode }) {
	return <div className="ok-box">{children}</div>;
}

export function WarnBox({ children }: { children: ReactNode }) {
	return <div className="warn-box">{children}</div>;
}

export function Hint({ children }: { children: ReactNode }) {
	return <p className="hint">{children}</p>;
}

export function Stat({ label, value }: { label: ReactNode; value: ReactNode }) {
	return (
		<div className="result-card">
			<div className="result-label">{label}</div>
			<div className="result-value">{value}</div>
		</div>
	);
}

export function ResultCard({
	label,
	value,
	copy = true,
	mono = true,
}: {
	label: ReactNode;
	value: string;
	copy?: boolean;
	mono?: boolean;
}) {
	return (
		<div className="result-card">
			<div className="result-label">{label}</div>
			<div className="result-value" style={mono ? undefined : { fontFamily: "var(--font-sans)" }}>
				<span className="grow break">{value}</span>
				{copy && value && <CopyButton value={value} label="" size="sm" className="btn-ghost" />}
			</div>
		</div>
	);
}

export function Output({
	value,
	placeholder = "Output appears here",
	minHeight,
}: {
	value: string;
	placeholder?: string;
	minHeight?: number;
}) {
	return (
		<div className="output" style={minHeight ? { minHeight } : undefined}>
			{value || <span className="faint">{placeholder}</span>}
		</div>
	);
}

export function Kbd({ children }: { children: ReactNode }) {
	return <kbd className="kbd">{children}</kbd>;
}

export function Tabs<T extends string>({
	value,
	onChange,
	tabs,
}: {
	value: T;
	onChange: (value: T) => void;
	tabs: Option<T>[];
}) {
	return (
		<div className="tabs" role="tablist">
			{tabs.map(tab => (
				<button
					key={tab.value}
					type="button"
					role="tab"
					aria-selected={value === tab.value}
					className="tab"
					data-active={value === tab.value}
					onClick={() => onChange(tab.value)}
				>
					{tab.label}
				</button>
			))}
		</div>
	);
}

export type { CodeAreaProps };
