import { useSyncExternalStore } from "react";

export type ConsoleLevel = "log" | "info" | "warn" | "error" | "result";

export interface ConsoleEntry {
	id: number;
	level: ConsoleLevel;
	text: string;
	at: number;
}

let entries: ConsoleEntry[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit(): void {
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function pushConsole(level: ConsoleLevel, text: string): void {
	entries = [...entries, { id: nextId++, level, text, at: Date.now() }].slice(-500);
	emit();
}

export function clearConsole(): void {
	entries = [];
	emit();
}

export function useConsoleEntries(): ConsoleEntry[] {
	return useSyncExternalStore(
		subscribe,
		() => entries,
		() => entries,
	);
}

export function formatConsoleValue(value: unknown): string {
	if (typeof value === "string") return value;
	if (value instanceof Error) return `${value.name}: ${value.message}`;
	if (typeof value === "undefined") return "undefined";
	if (typeof value === "function") return value.toString();
	if (typeof value === "bigint") return `${value}n`;
	if (typeof value === "symbol") return value.toString();
	try {
		return JSON.stringify(value, null, 2) ?? String(value);
	} catch {
		return String(value);
	}
}
