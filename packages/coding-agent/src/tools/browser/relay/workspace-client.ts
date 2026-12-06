/**
 * HTTP client for browser workspaces served by the omp relay. Used by the `browser.workspace` eval helpers, the
 * browser tool action, and `omp browser-workspace`; it never opens a browser itself.
 */

import { WorkspaceError } from "./workspaces";

/** How long a workspace request may wait for the relay. */
const DEFAULT_TIMEOUT_MS = 60_000;

/** Call one workspace route on a running relay. */
export async function callWorkspaceRelay(
	relayUrl: string,
	path: string,
	init: RequestInit = {},
	timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<unknown> {
	const base = relayUrl.trim().replace(/\/+$/, "");
	const signal = init.signal
		? AbortSignal.any([init.signal, AbortSignal.timeout(timeoutMs)])
		: AbortSignal.timeout(timeoutMs);
	let response: Response;
	try {
		response = await fetch(`${base}${path}`, { ...init, signal });
	} catch (error) {
		if (signal.aborted) throw new WorkspaceError(`workspace relay request timed out after ${timeoutMs}ms`, 504);
		throw new WorkspaceError(
			`could not reach the omp browser relay at ${base}: ${error instanceof Error ? error.message : String(error)}`,
			503,
		);
	}
	const text = await response.text();
	let body: unknown;
	try {
		body = text === "" ? undefined : JSON.parse(text);
	} catch {
		body = text;
	}
	if (!response.ok) {
		const message =
			body && typeof body === "object" && "error" in body && typeof body.error === "string"
				? body.error
				: `workspace relay answered ${response.status}`;
		throw new WorkspaceError(message, response.status);
	}
	return body;
}

/** List workspaces stored by a relay. */
export async function listRelayWorkspaces(relayUrl: string, timeoutMs?: number): Promise<unknown> {
	return await callWorkspaceRelay(relayUrl, "/omp/workspaces", {}, timeoutMs);
}

/** Read one workspace. */
export async function getRelayWorkspace(relayUrl: string, name: string, timeoutMs?: number): Promise<unknown> {
	return await callWorkspaceRelay(relayUrl, `/omp/workspaces/${encodeURIComponent(name)}`, {}, timeoutMs);
}

/** Run one workspace operation (`sync`, `open`, `nav`, `focus`, `close`). */
export async function mutateRelayWorkspace(
	relayUrl: string,
	name: string,
	operation: "sync" | "open" | "nav" | "focus" | "close",
	body: Record<string, unknown> = {},
	timeoutMs?: number,
): Promise<unknown> {
	return await callWorkspaceRelay(
		relayUrl,
		`/omp/workspaces/${encodeURIComponent(name)}/${operation}`,
		{
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		},
		timeoutMs,
	);
}
