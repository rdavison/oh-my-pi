import { compressToEncodedURIComponent, decompressFromEncodedURIComponent } from "lz-string";
import type { Dispatch, SetStateAction } from "react";
import { useEffect, useRef, useState } from "react";

const STORAGE_PREFIX = "utils:tool:";
const MAX_HASH_LENGTH = 6_000;

function readHash<T>(id: string): T | undefined {
	const packed = new URLSearchParams(window.location.hash.slice(1)).get("s");
	if (!packed) return undefined;
	try {
		const payload = JSON.parse(decompressFromEncodedURIComponent(packed)) as { t?: string; v?: T };
		return payload.t === id ? payload.v : undefined;
	} catch {
		return undefined;
	}
}

function readStorage<T>(id: string): T | undefined {
	try {
		const raw = localStorage.getItem(STORAGE_PREFIX + id);
		return raw ? (JSON.parse(raw) as T) : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Keeps a tool's state in localStorage and mirrors it into the URL hash
 * (compressed) so the current result can be shared as a link.
 */
export function useShareState<T>(id: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
	const [state, setState] = useState<T>(() => readHash<T>(id) ?? readStorage<T>(id) ?? initial);
	const firstRun = useRef(true);

	useEffect(() => {
		const timer = setTimeout(() => {
			if (firstRun.current) {
				firstRun.current = false;
				// Leave untouched tools on a clean URL; restored or shared state keeps its hash.
				if (JSON.stringify(state) === JSON.stringify(initial) && !window.location.hash) return;
			}
			let json: string;
			try {
				json = JSON.stringify(state);
			} catch {
				return;
			}
			try {
				localStorage.setItem(STORAGE_PREFIX + id, json);
			} catch {
				// Storage can be full or blocked; sharing still works from state.
			}
			try {
				const packed = compressToEncodedURIComponent(JSON.stringify({ t: id, v: state }));
				const next =
					packed.length <= MAX_HASH_LENGTH ? `${window.location.pathname}#s=${packed}` : window.location.pathname;
				window.history.replaceState(null, "", next);
			} catch {
				// Ignore states that cannot be serialized.
			}
		}, 250);
		return () => clearTimeout(timer);
	}, [id, state, initial]);

	return [state, setState];
}

export function resetToolState(id: string): void {
	try {
		localStorage.removeItem(STORAGE_PREFIX + id);
	} catch {
		// ignore
	}
}
