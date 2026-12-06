/**
 * `omp browser-workspace` implementation: list, read, and reconcile browser workspaces served by the omp relay.
 * Standalone CLI command — console output here is intentional user-facing output.
 */

import { isEnoent, isRecord } from "@oh-my-pi/pi-utils";
import { discoverRelayEndpoints } from "../tools/browser/relay/discovery";
import { getRelayWorkspace, listRelayWorkspaces, mutateRelayWorkspace } from "../tools/browser/relay/workspace-client";
import { WorkspaceError } from "../tools/browser/relay/workspaces";

/** Actions the command accepts. */
export const BROWSER_WORKSPACE_ACTIONS = ["list", "get", "sync", "open", "nav", "focus", "close"] as const;

/** One selected browser-workspace action. */
export type BrowserWorkspaceAction = (typeof BROWSER_WORKSPACE_ACTIONS)[number];

/** Parsed browser-workspace command arguments. */
export interface BrowserWorkspaceCommandArgs {
	action: BrowserWorkspaceAction;
	/** Workspace name (required except for `list`). */
	name?: string;
	/** URL for `open`/`nav`. */
	url?: string;
	/** Workspace tab id for `nav`, `focus`, or `close`. */
	tab?: string;
	/** Workspace window id for `open`. */
	window?: string;
	/** JSON state file for `sync`; omitted applies the stored file. */
	file?: string;
	/** Close every workspace tab (`close`). */
	all?: boolean;
	/** Close workspace-group tabs not named by the desired state (`sync`). */
	prune?: boolean;
	/** Relay base URL; defaults to the newest live local relay. */
	relay?: string;
	/** Emit machine-readable JSON. */
	json?: boolean;
}

/** Run one browser-workspace command. */
export async function runBrowserWorkspaceCommand(args: BrowserWorkspaceCommandArgs): Promise<void> {
	const relay = await resolveRelay(args.relay);
	if (relay === undefined) {
		throw new WorkspaceError(
			"No omp browser relay is running. Open Chrome with the omp extension, or pass --relay http://127.0.0.1:<port>.",
			503,
		);
	}
	if (args.action !== "list" && (args.name === undefined || args.name.length === 0)) {
		throw new WorkspaceError(`${args.action} needs a workspace name`, 400);
	}
	let result: unknown;
	switch (args.action) {
		case "list":
			result = await listRelayWorkspaces(relay);
			break;
		case "get":
			result = await getRelayWorkspace(relay, args.name!);
			break;
		case "sync": {
			const state = args.file === undefined ? undefined : await readStateFile(args.file);
			result = await mutateRelayWorkspace(relay, args.name!, "sync", {
				...(state === undefined ? {} : { state }),
				prune: args.prune === true,
			});
			break;
		}
		case "open":
			if (args.url === undefined) throw new WorkspaceError("open needs a URL", 400);
			result = await mutateRelayWorkspace(relay, args.name!, "open", {
				url: args.url,
				...(args.window === undefined ? {} : { window: args.window }),
				active: true,
			});
			break;
		case "nav":
			if (args.tab === undefined || args.url === undefined) {
				throw new WorkspaceError("nav needs --tab and a URL", 400);
			}
			result = await mutateRelayWorkspace(relay, args.name!, "nav", { tab: args.tab, url: args.url });
			break;
		case "focus": {
			const target: { tab?: string } = {};
			if (args.tab !== undefined) target.tab = args.tab;
			result = await mutateRelayWorkspace(relay, args.name!, "focus", target);
			break;
		}
		case "close": {
			if (args.tab === undefined && args.all !== true) {
				throw new WorkspaceError("close needs --tab or --all", 400);
			}
			const target: { tab?: string; all: boolean } = { all: args.all === true };
			if (args.tab !== undefined) target.tab = args.tab;
			result = await mutateRelayWorkspace(relay, args.name!, "close", target);
			break;
		}
	}
	if (args.json === true) {
		process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
		return;
	}
	if (args.action === "list") {
		printWorkspaceList(result);
		return;
	}
	printWorkspaceSnapshot(result, args.action === "open" && isRecord(result) ? result.tabId : undefined);
}

async function resolveRelay(configured: string | undefined): Promise<string | undefined> {
	if (configured !== undefined) return configured.trim().replace(/\/+$/, "");
	return (await discoverRelayEndpoints())[0];
}

async function readStateFile(file: string): Promise<unknown> {
	let text: string;
	try {
		text = await Bun.file(file).text();
	} catch (error) {
		if (isEnoent(error)) throw new WorkspaceError(`workspace state file not found: ${file}`, 400);
		throw error;
	}
	try {
		return JSON.parse(text);
	} catch {
		throw new WorkspaceError(`workspace state file is not valid JSON: ${file}`, 400);
	}
}

function printWorkspaceList(result: unknown): void {
	const workspaces = isRecord(result) && Array.isArray(result.workspaces) ? result.workspaces : [];
	if (workspaces.length === 0) {
		console.log("No browser workspaces.");
		return;
	}
	for (const workspace of workspaces) {
		if (!isRecord(workspace) || typeof workspace.name !== "string") continue;
		const windows = typeof workspace.windows === "number" ? workspace.windows : 0;
		const tabs = typeof workspace.tabs === "number" ? workspace.tabs : 0;
		const instance = typeof workspace.instanceId === "string" ? `  chrome:${workspace.instanceId.slice(0, 8)}` : "";
		const error = typeof workspace.error === "string" ? ` (${workspace.error})` : "";
		console.log(`${workspace.name}  ${windows} window(s)  ${tabs} tab(s)${instance}${error}`);
	}
}

function printWorkspaceSnapshot(result: unknown, tabId: unknown): void {
	if (!isRecord(result)) {
		console.log("(workspace returned no state)");
		return;
	}
	const name = typeof result.name === "string" ? result.name : "";
	const desired = isRecord(result.desired) ? result.desired : undefined;
	const windows = desired && Array.isArray(desired.windows) ? desired.windows : [];
	const tabs = windows.reduce(
		(count, window) => count + (isRecord(window) && Array.isArray(window.tabs) ? window.tabs.length : 0),
		0,
	);
	const missing = Array.isArray(result.missing) ? result.missing.length : 0;
	console.log(
		`${name}: ${tabs} desired tab(s) in ${windows.length} window(s)${missing > 0 ? `, ${missing} missing` : ""}`,
	);
	if (typeof tabId === "string") console.log(`tab: ${tabId}`);
	const observed = isRecord(result.observed) && Array.isArray(result.observed.windows) ? result.observed.windows : [];
	for (const window of observed) {
		if (!isRecord(window) || !Array.isArray(window.tabs)) continue;
		const title = typeof window.title === "string" ? window.title : "";
		console.log(
			`  group ${String(window.groupId ?? "?")} ${title ? `"${title}"` : ""} window ${String(window.windowId ?? "?")}`,
		);
		for (const tab of window.tabs) {
			if (!isRecord(tab)) continue;
			const spec = typeof tab.specId === "string" ? `${tab.specId} ` : "";
			const active = tab.active === true ? " *" : "";
			console.log(`    ${spec}${String(tab.tabId ?? "?")} ${String(tab.url ?? "")}${active}`);
		}
	}
}
