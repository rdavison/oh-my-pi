/**
 * Browser workspaces: named, persistent sets of Chrome windows and tabs owned by omp's browser relay.
 *
 * A workspace's desired state lives in `~/.omp/browser/workspaces/<name>.json`. Each window is a Chrome tab
 * group titled `omp:ws:<workspace>:<window>`; a sidecar `<name>.observed.json` remembers which Chrome tab and
 * window each desired tab is bound to, so navigation, user edits, and Chrome restarts can be reconciled without
 * fighting the person. Rex is not involved: this is browser-native state, driven through the omp relay.
 */

import * as fs from "node:fs/promises";
import * as path from "node:path";
import { isEnoent, isRecord, withFileLock } from "@oh-my-pi/pi-utils";
import { getBrowserWorkspacesDir } from "@oh-my-pi/pi-utils/dirs";
import { writeFileAtomically } from "../../../utils/atomic-file";

/** Chrome's tab-group colors. */
export type WorkspaceColor = "grey" | "blue" | "red" | "yellow" | "green" | "pink" | "purple" | "cyan" | "orange";

const WORKSPACE_COLORS: readonly WorkspaceColor[] = [
	"blue",
	"green",
	"yellow",
	"orange",
	"red",
	"pink",
	"purple",
	"cyan",
	"grey",
];

const WORKSPACE_GROUP_PREFIX = "omp:ws:";
const SLUG = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const WINDOW_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;
const LOCK_RETRIES = 100;
const LOCK_RETRY_MS = 100;

/** A tab the user wants open in a workspace. */
export interface WorkspaceTabSpec {
	/** Stable workspace-local tab id; generated when omitted from a hand-written file. */
	id: string;
	url: string;
	/** Whether this is the selected tab of its window. */
	active?: boolean;
}

/** A Chrome window the user wants open for a workspace. */
export interface WorkspaceWindowSpec {
	/** Stable workspace-local window id, used in the Chrome group title. */
	id: string;
	tabs: WorkspaceTabSpec[];
}

/** The persisted desired state of one workspace. */
export interface WorkspaceFile {
	version: 1;
	name: string;
	updatedAt: string;
	/** Window whose selected tab is brought forward; defaults to the first. */
	activeWindow?: string;
	windows: WorkspaceWindowSpec[];
}

/** One tab as the relay's Chrome reports it. */
export interface WorkspaceTabView {
	/** Relay-internal tab key (`<instance>:<chrome tab id>`), accepted by tab operations. */
	tabKey: string;
	tabId: number;
	windowId: number;
	groupId: number;
	url: string;
	title: string;
	active: boolean;
	discarded: boolean;
	pinned: boolean;
}

/** One workspace group as Chrome reports it. */
export interface WorkspaceGroupView {
	groupId: number;
	windowId: number;
	title: string;
	color: string;
	tabs: WorkspaceTabView[];
}

/**
 * The Chrome operations a workspace reconciler needs. `RelayBridge` implements this; tests use an in-memory fake.
 * All methods act on one connected Chrome instance, identified by {@link WorkspaceBrowser.instanceId}.
 */
export interface WorkspaceBrowser {
	/** The Chrome instance a workspace drives, or undefined while the relay extension is not connected. */
	instanceId(): string | undefined;
	/** Every live tab of `instanceId`, grouped or not. */
	tabs(instanceId: string): WorkspaceTabView[];
	/** Groups whose title starts with `titlePrefix`, with their member tabs. */
	groups(instanceId: string, titlePrefix: string): Promise<WorkspaceGroupView[]>;
	createWindow(
		instanceId: string,
		url: string,
		focused: boolean,
	): Promise<{ windowId: number; tabs: WorkspaceTabView[] }>;
	updateWindow(instanceId: string, windowId: number, options: { focused?: boolean }): Promise<void>;
	/** Close an empty Chrome window this workspace created. */
	closeWindow(instanceId: string, windowId: number): Promise<void>;
	createTab(instanceId: string, windowId: number, url: string, active: boolean): Promise<WorkspaceTabView>;
	closeTab(tabKey: string): Promise<void>;
	activateTab(tabKey: string): Promise<void>;
	navigateTab(tabKey: string, url: string): Promise<void>;
	groupTabs(instanceId: string, tabKeys: string[], title: string, color: WorkspaceColor): Promise<void>;
	ungroupTabs(instanceId: string, tabKeys: string[]): Promise<void>;
}

/** One tab Chrome shows in a workspace group, with the desired tab it satisfies when known. */
export interface WorkspaceObservedTab extends WorkspaceTabView {
	/** Workspace tab id this Chrome tab is bound to. */
	specId?: string;
}

/** One Chrome window observed for a workspace. */
export interface WorkspaceObservedWindow {
	groupId: number;
	windowId: number;
	title: string;
	color: string;
	/** Workspace window id named by the group title. */
	specId: string;
	tabs: WorkspaceObservedTab[];
}

/** A workspace's desired state and, when Chrome is connected, what is actually open. */
export interface WorkspaceSnapshot {
	name: string;
	file: string;
	desired: WorkspaceFile;
	observed: { instanceId: string; windows: WorkspaceObservedWindow[] } | null;
	/** Desired tabs not found in a workspace group. */
	missing: Array<{ window: string; tab: string; url: string }>;
}

/** A workspace file listed without contacting Chrome. */
export interface WorkspaceSummary {
	name: string;
	file: string;
	updatedAt: string;
	windows: number;
	tabs: number;
	/** Chrome install whose tabs the workspace is bound to, when it has been opened. */
	instanceId?: string;
	/** Set when the file could not be parsed; the workspace is listed but unusable. */
	error?: string;
}

/** A workspace operation that maps to an HTTP status. */
export class WorkspaceError extends Error {
	readonly status: number;
	constructor(message: string, status = 400) {
		super(message);
		this.name = "WorkspaceError";
		this.status = status;
	}
}

interface WorkspaceTabBinding {
	chromeTabId: number;
	chromeWindowId: number;
	groupId?: number;
}

interface WorkspaceWindowBinding {
	chromeWindowId: number;
	groupId?: number;
}

interface WorkspaceBindingsFile {
	version: 1;
	instanceId?: string;
	updatedAt?: string;
	windows: Record<string, WorkspaceWindowBinding>;
	tabs: Record<string, WorkspaceTabBinding>;
}

/** Options accepted by a workspace sync. */
export interface WorkspaceSyncOptions {
	/** Close tabs in workspace groups that the desired state no longer names. */
	prune?: boolean;
	/** Bring the active window forward (default true). */
	focus?: boolean;
}

/** Where a workspace mutation targets a tab. */
export interface WorkspaceTabTarget {
	tab?: string;
}

/** Options for opening one workspace tab. */
export interface WorkspaceOpenInput {
	url: string;
	/** Workspace window id; defaults to the active window, else the first. */
	window?: string;
	/** Select the new tab and bring its window forward (default true). */
	active?: boolean;
}

/** The browser workspace store and reconciler. */
export class WorkspaceManager {
	readonly #browser: WorkspaceBrowser;
	readonly #dir: string;
	readonly #chains = new Map<string, Promise<unknown>>();

	constructor(options: { browser: WorkspaceBrowser; dir?: string }) {
		this.#browser = options.browser;
		this.#dir = options.dir ?? getBrowserWorkspacesDir();
	}

	/** List workspace files without requiring Chrome. */
	async list(): Promise<WorkspaceSummary[]> {
		let names: string[];
		try {
			names = await fs.readdir(this.#dir);
		} catch (error) {
			if (isEnoent(error)) return [];
			throw error;
		}
		const summaries: WorkspaceSummary[] = [];
		for (const file of names) {
			if (!file.endsWith(".json") || file.endsWith(".observed.json")) continue;
			const name = file.slice(0, -".json".length);
			if (!SLUG.test(name)) continue;
			const pathname = path.join(this.#dir, file);
			try {
				const state = await readWorkspaceFile(pathname, name);
				if (!state) continue;
				const bindings = await readBindingsFile(path.join(this.#dir, `${name}.observed.json`));
				summaries.push({
					name,
					file: pathname,
					updatedAt: state.updatedAt,
					windows: state.windows.length,
					tabs: state.windows.reduce((count, window) => count + window.tabs.length, 0),
					...(bindings.instanceId === undefined ? {} : { instanceId: bindings.instanceId }),
				});
			} catch (error) {
				summaries.push({
					name,
					file: pathname,
					updatedAt: "",
					windows: 0,
					tabs: 0,
					error: error instanceof Error ? error.message : String(error),
				});
			}
		}
		return summaries.sort((a, b) => a.name.localeCompare(b.name));
	}

	/** Read a workspace's desired state and, when Chrome is connected, its observed tabs. */
	async get(name: string): Promise<WorkspaceSnapshot> {
		assertWorkspaceName(name);
		const desired = await readWorkspaceFile(this.#file(name), name);
		if (!desired) throw new WorkspaceError(`workspace ${JSON.stringify(name)} does not exist`, 404);
		const bindings = await readBindingsFile(this.#bindingsFile(name));
		return await this.#snapshot(name, desired, bindings);
	}

	/**
	 * Reconcile a workspace. With `state`, that state replaces the file; without it, the stored state is applied.
	 * Existing Chrome tabs are adopted by their bindings, then by URL; missing ones are created and grouped. A tab
	 * the user moved out of its workspace group is left alone rather than fought over.
	 */
	async sync(name: string, state?: unknown, options: WorkspaceSyncOptions = {}): Promise<WorkspaceSnapshot> {
		assertWorkspaceName(name);
		return await this.#serialize(name, () =>
			this.#withLock(name, async () => {
				const current = await this.#readLocked(name);
				const desired = state === undefined ? current.desired : normalizeWorkspaceState(state, name);
				if (!desired) throw new WorkspaceError(`workspace ${JSON.stringify(name)} does not exist`, 404);
				await this.#writeLocked(name, desired);
				await this.#reconcile(name, desired, current.bindings, options);
				await this.#writeBindingsLocked(name, current.bindings);
				return await this.#snapshot(name, desired, current.bindings);
			}),
		);
	}

	/** Add one tab to a workspace, creating the workspace and its default window when needed. */
	async open(name: string, input: WorkspaceOpenInput): Promise<{ workspace: WorkspaceSnapshot; tabId: string }> {
		assertWorkspaceName(name);
		const url = normalizeWorkspaceUrl(input.url);
		return await this.#serialize(name, () =>
			this.#withLock(name, async () => {
				const current = await this.#readLocked(name);
				const desired = current.desired ?? emptyWorkspace(name);
				const windowId = input.window ?? desired.activeWindow ?? desired.windows[0]?.id ?? "main";
				let window = desired.windows.find(candidate => candidate.id === windowId);
				if (!window) {
					window = { id: windowId, tabs: [] };
					desired.windows.push(window);
				}
				const tabId = newTabId(desired);
				if (input.active !== false) {
					for (const tab of window.tabs) tab.active = false;
				}
				window.tabs.push({ id: tabId, url, ...(input.active === false ? {} : { active: true }) });
				if (input.active !== false) desired.activeWindow = windowId;
				await this.#writeLocked(name, desired);
				await this.#reconcile(name, desired, current.bindings, { focus: input.active !== false });
				await this.#writeBindingsLocked(name, current.bindings);
				return { workspace: await this.#snapshot(name, desired, current.bindings), tabId };
			}),
		);
	}

	/** Change one desired tab's URL and navigate its Chrome tab when it is open. */
	async nav(name: string, input: { tab: string; url: string }): Promise<WorkspaceSnapshot> {
		assertWorkspaceName(name);
		const url = normalizeWorkspaceUrl(input.url);
		return await this.#serialize(name, () =>
			this.#withLock(name, async () => {
				const current = await this.#readLocked(name);
				if (!current.desired) throw new WorkspaceError(`workspace ${JSON.stringify(name)} does not exist`, 404);
				const tab = findSpec(current.desired, input.tab);
				if (!tab)
					throw new WorkspaceError(
						`workspace ${JSON.stringify(name)} has no tab ${JSON.stringify(input.tab)}`,
						404,
					);
				tab.url = url;
				await this.#writeLocked(name, current.desired);
				const binding = current.bindings.tabs[tab.id];
				const instanceId = this.#browser.instanceId();
				const live = instanceId
					? this.#browser.tabs(instanceId).find(candidate => candidate.tabId === binding?.chromeTabId)
					: undefined;
				if (live) {
					await this.#browser.navigateTab(live.tabKey, url);
				} else {
					await this.#reconcile(name, current.desired, current.bindings, { focus: false });
				}
				await this.#writeBindingsLocked(name, current.bindings);
				return await this.#snapshot(name, current.desired, current.bindings);
			}),
		);
	}

	/** Bring a workspace tab, or its active tab, to the front. */
	async focus(name: string, target: WorkspaceTabTarget = {}): Promise<WorkspaceSnapshot> {
		assertWorkspaceName(name);
		return await this.#serialize(name, () =>
			this.#withLock(name, async () => {
				const current = await this.#readLocked(name);
				if (!current.desired) throw new WorkspaceError(`workspace ${JSON.stringify(name)} does not exist`, 404);
				const instanceId = this.#browser.instanceId();
				if (!instanceId) throw new WorkspaceError("the omp browser relay is not connected", 503);
				const live = this.#browser.tabs(instanceId);
				const spec = target.tab === undefined ? activeSpec(current.desired) : findSpec(current.desired, target.tab);
				if (!spec) {
					throw new WorkspaceError(
						target.tab === undefined
							? `workspace ${JSON.stringify(name)} has no tabs to focus`
							: `workspace ${JSON.stringify(name)} has no tab ${JSON.stringify(target.tab)}`,
						404,
					);
				}
				const binding = current.bindings.tabs[spec.id];
				const tab = live.find(candidate => candidate.tabId === binding?.chromeTabId);
				if (!tab)
					throw new WorkspaceError(`workspace tab ${JSON.stringify(spec.id)} is not open; run sync first`, 409);
				await this.#browser.activateTab(tab.tabKey);
				await this.#browser.updateWindow(instanceId, tab.windowId, { focused: true });
				return await this.#snapshot(name, current.desired, current.bindings);
			}),
		);
	}

	/** Remove one desired tab, or every tab of the workspace, from Chrome and the state file. */
	async close(name: string, target: WorkspaceTabTarget & { all?: boolean } = {}): Promise<WorkspaceSnapshot> {
		assertWorkspaceName(name);
		return await this.#serialize(name, () =>
			this.#withLock(name, async () => {
				const current = await this.#readLocked(name);
				if (!current.desired) throw new WorkspaceError(`workspace ${JSON.stringify(name)} does not exist`, 404);
				const instanceId = this.#browser.instanceId();
				const live = instanceId ? this.#browser.tabs(instanceId) : [];
				const doomed = new Set<string>();
				if (target.all === true) {
					for (const window of current.desired.windows) for (const tab of window.tabs) doomed.add(tab.id);
				} else {
					if (target.tab === undefined) {
						throw new WorkspaceError("workspace close needs a tab id or all: true", 400);
					}
					const tab = findSpec(current.desired, target.tab);
					if (!tab)
						throw new WorkspaceError(
							`workspace ${JSON.stringify(name)} has no tab ${JSON.stringify(target.tab)}`,
							404,
						);
					doomed.add(tab.id);
				}
				const affectedWindows = new Set<number>();
				const doomedTabKeys = new Set<string>();
				for (const specId of doomed) {
					const binding = current.bindings.tabs[specId];
					if (binding) affectedWindows.add(binding.chromeWindowId);
					const tab = live.find(candidate => candidate.tabId === binding?.chromeTabId);
					if (tab && instanceId) {
						doomedTabKeys.add(tab.tabKey);
						await this.#browser.ungroupTabs(instanceId, [tab.tabKey]).catch(() => undefined);
						await this.#browser.closeTab(tab.tabKey).catch(() => undefined);
					}
					delete current.bindings.tabs[specId];
				}
				if (instanceId && target.all === true) {
					// Bindings can be stale or lost: every tab still in the workspace groups belongs to the workspace.
					const groups = await this.#browser.groups(instanceId, this.#prefix(name));
					for (const group of groups) {
						for (const tab of group.tabs) {
							if (doomedTabKeys.has(tab.tabKey)) continue;
							doomedTabKeys.add(tab.tabKey);
							affectedWindows.add(tab.windowId);
							await this.#browser.ungroupTabs(instanceId, [tab.tabKey]).catch(() => undefined);
							await this.#browser.closeTab(tab.tabKey).catch(() => undefined);
						}
					}
				}
				if (instanceId) {
					// The bridge may still list a tab closed a moment ago; count from the set read before closing.
					const remaining = live.filter(tab => !doomedTabKeys.has(tab.tabKey));
					for (const windowId of affectedWindows) {
						if (remaining.some(tab => tab.windowId === windowId)) continue;
						await this.#closeWindow(instanceId, windowId);
						for (const [windowSpecId, binding] of Object.entries(current.bindings.windows)) {
							if (binding.chromeWindowId === windowId) delete current.bindings.windows[windowSpecId];
						}
					}
				}
				if (target.all === true) {
					current.desired.windows = [];
					current.desired.activeWindow = undefined;
					current.bindings.windows = {};
				} else {
					for (const window of current.desired.windows) {
						window.tabs = window.tabs.filter(tab => !doomed.has(tab.id));
					}
					current.desired.windows = current.desired.windows.filter(window => window.tabs.length > 0);
					if (
						current.desired.activeWindow &&
						!current.desired.windows.some(window => window.id === current.desired?.activeWindow)
					) {
						current.desired.activeWindow = current.desired.windows[0]?.id;
					}
				}
				await this.#writeLocked(name, current.desired);
				if (current.desired.windows.length > 0) {
					await this.#reconcile(name, current.desired, current.bindings, { focus: false });
				}
				await this.#writeBindingsLocked(name, current.bindings);
				return await this.#snapshot(name, current.desired, current.bindings);
			}),
		);
	}

	async #serialize<T>(name: string, fn: () => Promise<T>): Promise<T> {
		const prior = this.#chains.get(name) ?? Promise.resolve();
		const run = prior.then(fn, fn);
		const tail = run.then(
			() => undefined,
			() => undefined,
		);
		this.#chains.set(name, tail);
		void tail.then(() => {
			if (this.#chains.get(name) === tail) this.#chains.delete(name);
		});
		return await run;
	}

	async #withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
		await fs.mkdir(this.#dir, { recursive: true });
		return await withFileLock(this.#file(name), fn, { retries: LOCK_RETRIES, retryDelayMs: LOCK_RETRY_MS });
	}

	#file(name: string): string {
		return path.join(this.#dir, `${name}.json`);
	}

	#bindingsFile(name: string): string {
		return path.join(this.#dir, `${name}.observed.json`);
	}

	#prefix(name: string): string {
		return `${WORKSPACE_GROUP_PREFIX}${name}:`;
	}

	#groupTitle(name: string, windowId: string): string {
		return `${this.#prefix(name)}${windowId}`;
	}

	async #readLocked(name: string): Promise<{ desired?: WorkspaceFile; bindings: WorkspaceBindingsFile }> {
		const desired = (await readWorkspaceFile(this.#file(name), name)) ?? undefined;
		const bindings = await readBindingsFile(this.#bindingsFile(name));
		return { desired, bindings };
	}

	async #writeLocked(name: string, desired: WorkspaceFile): Promise<void> {
		desired.version = 1;
		desired.name = name;
		desired.updatedAt = new Date().toISOString();
		await writeFileAtomically(this.#file(name), `${JSON.stringify(desired, null, 2)}\n`);
	}

	async #writeBindingsLocked(name: string, bindings: WorkspaceBindingsFile): Promise<void> {
		bindings.version = 1;
		bindings.updatedAt = new Date().toISOString();
		await writeFileAtomically(this.#bindingsFile(name), `${JSON.stringify(bindings, null, 2)}\n`);
	}

	async #reconcile(
		name: string,
		desired: WorkspaceFile,
		bindings: WorkspaceBindingsFile,
		options: WorkspaceSyncOptions,
	): Promise<void> {
		if (desired.windows.length === 0) return;
		const instanceId = this.#browser.instanceId();
		if (!instanceId) {
			throw new WorkspaceError("the omp browser relay is not connected; open Chrome with the omp extension", 503);
		}
		if (bindings.instanceId !== undefined && bindings.instanceId !== instanceId) {
			// A populated workspace belongs to the Chrome install its tabs were opened in; another relay cannot apply it
			// without leaving the old window behind. An emptied workspace may be reborn in the current install.
			if (Object.keys(bindings.tabs).length > 0 || Object.keys(bindings.windows).length > 0) {
				throw new WorkspaceError(
					`workspace ${JSON.stringify(name)} belongs to Chrome instance ${bindings.instanceId}; this relay serves ${instanceId}. Use the relay for that Chrome profile, or close the workspace there first.`,
					409,
				);
			}
		}
		bindings.instanceId = instanceId;
		let live = this.#browser.tabs(instanceId);
		const byChromeId = new Map(live.map(tab => [tab.tabId, tab]));
		for (const [specId, binding] of Object.entries(bindings.tabs)) {
			if (!byChromeId.has(binding.chromeTabId)) delete bindings.tabs[specId];
		}
		const groups = await this.#browser.groups(instanceId, this.#prefix(name));
		const desiredWindowId =
			desired.activeWindow && desired.windows.some(window => window.id === desired.activeWindow)
				? desired.activeWindow
				: desired.windows[0].id;
		for (const windowSpec of desired.windows) {
			const title = this.#groupTitle(name, windowSpec.id);
			let group = groups.find(candidate => candidate.title === title);
			let windowId: number | undefined = group?.windowId ?? bindings.windows[windowSpec.id]?.chromeWindowId;
			if (windowId !== undefined && !live.some(tab => tab.windowId === windowId)) windowId = undefined;
			// A new window's own starter tabs (about:blank, New Tab) are closed once the desired tabs exist.
			let createdTabs: WorkspaceTabView[] = [];
			const freshWindow = windowId === undefined;
			if (freshWindow) {
				const created = await this.#browser.createWindow(instanceId, "about:blank", false);
				windowId = created.windowId;
				createdTabs = created.tabs;
				live = this.#browser.tabs(instanceId);
				byChromeId.clear();
				for (const tab of live) byChromeId.set(tab.tabId, tab);
				group = undefined;
			}
			if (windowId === undefined)
				throw new WorkspaceError(`could not create a Chrome window for workspace ${JSON.stringify(name)}`, 502);
			const targetWindowId = windowId;
			const matched: Array<{ spec: WorkspaceTabSpec; tab: WorkspaceTabView }> = [];
			for (const spec of windowSpec.tabs) {
				let tab: WorkspaceTabView | undefined;
				if (!freshWindow) {
					const binding = bindings.tabs[spec.id];
					tab = binding ? byChromeId.get(binding.chromeTabId) : undefined;
					if (tab && tab.groupId !== -1 && group !== undefined && tab.groupId !== group.groupId) {
						// The user moved this tab into a group of their own: leave it there and open a fresh tab.
						delete bindings.tabs[spec.id];
						tab = undefined;
					}
					if (!tab) tab = findTabByUrl(live, targetWindowId, group, spec.url);
				}
				if (!tab) {
					tab = await this.#browser.createTab(instanceId, targetWindowId, spec.url, false);
					if (!freshWindow) {
						live = this.#browser.tabs(instanceId);
						byChromeId.set(tab.tabId, tab);
					}
				}
				matched.push({ spec, tab });
				bindings.tabs[spec.id] = {
					chromeTabId: tab.tabId,
					chromeWindowId: targetWindowId,
					groupId: group?.groupId,
				};
			}
			if (matched.length > 0) {
				await this.#browser.groupTabs(
					instanceId,
					matched.map(item => item.tab.tabKey),
					title,
					colorFor(name),
				);
			}
			for (const tab of createdTabs) {
				await this.#browser.closeTab(tab.tabKey).catch(() => undefined);
			}
			if (options.prune === true && group) {
				const keep = new Set(matched.map(item => item.tab.tabKey));
				for (const tab of group.tabs) {
					if (!keep.has(tab.tabKey)) await this.#browser.closeTab(tab.tabKey).catch(() => undefined);
				}
			}
			if (windowSpec.id === desiredWindowId && windowSpec.tabs.length > 0) {
				const activeSpec = windowSpec.tabs.find(tab => tab.active) ?? windowSpec.tabs[0];
				const active = matched.find(item => item.spec.id === activeSpec.id);
				if (active) await this.#browser.activateTab(active.tab.tabKey);
			}
		}
		const finalGroups = await this.#browser.groups(instanceId, this.#prefix(name));
		for (const windowSpec of desired.windows) {
			const group = finalGroups.find(candidate => candidate.title === this.#groupTitle(name, windowSpec.id));
			if (group) {
				bindings.windows[windowSpec.id] = { chromeWindowId: group.windowId, groupId: group.groupId };
				for (const binding of Object.values(bindings.tabs)) {
					if (binding.chromeWindowId === group.windowId) binding.groupId = group.groupId;
				}
			}
		}
		if (options.prune === true) {
			const wanted = new Set(desired.windows.map(window => this.#groupTitle(name, window.id)));
			for (const group of finalGroups) {
				if (wanted.has(group.title)) continue;
				const closing = new Set(group.tabs.map(tab => tab.tabKey));
				for (const tab of group.tabs) await this.#browser.closeTab(tab.tabKey).catch(() => undefined);
				const remaining = this.#browser.tabs(instanceId).filter(tab => !closing.has(tab.tabKey));
				if (!remaining.some(tab => tab.windowId === group.windowId)) {
					await this.#closeWindow(instanceId, group.windowId);
				}
			}
		}
		const desiredTabIds = new Set(desired.windows.flatMap(window => window.tabs.map(tab => tab.id)));
		for (const specId of Object.keys(bindings.tabs)) {
			if (!desiredTabIds.has(specId)) delete bindings.tabs[specId];
		}
		const desiredWindowIds = new Set(desired.windows.map(window => window.id));
		for (const windowSpecId of Object.keys(bindings.windows)) {
			if (!desiredWindowIds.has(windowSpecId)) delete bindings.windows[windowSpecId];
		}
		if (options.focus !== false) {
			const activeWindow = bindings.windows[desiredWindowId];
			if (activeWindow) await this.#browser.updateWindow(instanceId, activeWindow.chromeWindowId, { focused: true });
		}
	}

	async #closeWindow(instanceId: string, windowId: number): Promise<void> {
		try {
			await this.#browser.closeWindow(instanceId, windowId);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			if (!/No window with id|Invalid window/i.test(message)) throw error;
		}
	}

	async #snapshot(name: string, desired: WorkspaceFile, bindings: WorkspaceBindingsFile): Promise<WorkspaceSnapshot> {
		const instanceId = this.#browser.instanceId();
		if (!instanceId) {
			return { name, file: this.#file(name), desired, observed: null, missing: missingTabs(desired, new Set()) };
		}
		const groups = await this.#browser.groups(instanceId, this.#prefix(name));
		const specByChromeId = new Map<number, string>();
		for (const [specId, binding] of Object.entries(bindings.tabs)) {
			specByChromeId.set(binding.chromeTabId, specId);
		}
		const observed = groups.map(group => ({
			groupId: group.groupId,
			windowId: group.windowId,
			title: group.title,
			color: group.color,
			specId: group.title.startsWith(this.#prefix(name))
				? group.title.slice(this.#prefix(name).length)
				: group.title,
			tabs: group.tabs.map(tab => ({
				...tab,
				...(specByChromeId.has(tab.tabId) ? { specId: specByChromeId.get(tab.tabId) } : {}),
			})),
		}));
		const seen = new Set(observed.flatMap(window => window.tabs.flatMap(tab => (tab.specId ? [tab.specId] : []))));
		return {
			name,
			file: this.#file(name),
			desired,
			observed: { instanceId, windows: observed },
			missing: missingTabs(desired, seen),
		};
	}
}

/** Validate and fill one workspace state object; exported so tests and the CLI share the same rules. */
export function normalizeWorkspaceState(input: unknown, name: string): WorkspaceFile {
	assertWorkspaceName(name);
	const record = typeof input === "string" ? parseJson(input, "workspace state") : input;
	if (!isRecord(record)) throw new WorkspaceError("workspace state must be an object", 400);
	const rawWindows = record.windows;
	if (!Array.isArray(rawWindows)) throw new WorkspaceError("workspace state needs a windows array", 400);
	const usedTabIds = new Set<string>();
	const usedWindowIds = new Set<string>();
	const windows: WorkspaceWindowSpec[] = [];
	for (const [index, rawWindow] of rawWindows.entries()) {
		if (!isRecord(rawWindow)) throw new WorkspaceError(`windows[${index}] must be an object`, 400);
		const rawId = rawWindow.id;
		const windowId = typeof rawId === "string" && rawId.length > 0 ? rawId : index === 0 ? "main" : `w${index + 1}`;
		if (!WINDOW_ID.test(windowId)) {
			throw new WorkspaceError(`window id ${JSON.stringify(windowId)} must match ${WINDOW_ID.source}`, 400);
		}
		if (usedWindowIds.has(windowId)) throw new WorkspaceError(`duplicate window id ${JSON.stringify(windowId)}`, 400);
		usedWindowIds.add(windowId);
		const rawTabs = rawWindow.tabs;
		if (!Array.isArray(rawTabs))
			throw new WorkspaceError(`window ${JSON.stringify(windowId)} needs a tabs array`, 400);
		const tabs: WorkspaceTabSpec[] = [];
		for (const [tabIndex, rawTab] of rawTabs.entries()) {
			if (!isRecord(rawTab))
				throw new WorkspaceError(`window ${JSON.stringify(windowId)} tabs[${tabIndex}] must be an object`, 400);
			const url = normalizeWorkspaceUrl(typeof rawTab.url === "string" ? rawTab.url : "");
			let id = typeof rawTab.id === "string" && rawTab.id.length > 0 ? rawTab.id : `t${tabIndex + 1}`;
			if (!SLUG.test(id) && !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id)) {
				throw new WorkspaceError(
					`tab id ${JSON.stringify(id)} must be 1-64 letters, digits, dots, dashes or underscores`,
					400,
				);
			}
			while (usedTabIds.has(id)) id = newTabIdFrom(id, usedTabIds);
			usedTabIds.add(id);
			const requestedActive = rawTab.active === true;
			tabs.push({ id, url, ...(requestedActive && !tabs.some(tab => tab.active) ? { active: true } : {}) });
		}
		if (tabs.length === 0) continue;
		windows.push({ id: windowId, tabs });
	}
	const rawActiveWindow = record.activeWindow;
	const activeWindow =
		typeof rawActiveWindow === "string" && windows.some(window => window.id === rawActiveWindow)
			? rawActiveWindow
			: windows[0]?.id;
	return {
		version: 1,
		name,
		updatedAt: new Date().toISOString(),
		...(activeWindow === undefined ? {} : { activeWindow }),
		windows,
	};
}

/** Normalize a URL a workspace will open, adding `http://` for bare localhost or host:port input. */
export function normalizeWorkspaceUrl(raw: string): string {
	const trimmed = raw.trim();
	if (trimmed === "") throw new WorkspaceError("workspace tab URL must not be empty", 400);
	// `localhost:3000` and `example.com/docs` parse as schemes, not addresses; treat them as HTTP.
	if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) && HOSTISH_URL.test(trimmed)) {
		return new URL(`http://${trimmed}`).href;
	}
	let url: URL;
	try {
		url = new URL(trimmed);
	} catch {
		throw new WorkspaceError(`invalid workspace tab URL: ${JSON.stringify(raw)}`, 400);
	}
	if (!WORKSPACE_PROTOCOLS.has(url.protocol)) {
		throw new WorkspaceError(`workspace tab URL scheme ${JSON.stringify(url.protocol)} is not supported`, 400);
	}
	return url.href;
}

const HOSTISH_URL = /^(?:localhost|127\.0\.0\.1|\[::1\]|[a-z0-9.-]+)(?::\d+)?(?:[/?#]|$)/i;
const WORKSPACE_PROTOCOLS = new Set(["http:", "https:", "file:", "about:", "data:"]);

function assertWorkspaceName(name: string): void {
	if (!SLUG.test(name)) {
		throw new WorkspaceError(`workspace name ${JSON.stringify(name)} must match ${SLUG.source}`, 400);
	}
}

function emptyWorkspace(name: string): WorkspaceFile {
	return { version: 1, name, updatedAt: new Date().toISOString(), windows: [] };
}

function newTabId(state: WorkspaceFile): string {
	const used = new Set(state.windows.flatMap(window => window.tabs.map(tab => tab.id)));
	let id: string;
	do {
		id = `t-${crypto.randomUUID().slice(0, 8)}`;
	} while (used.has(id));
	return id;
}

function newTabIdFrom(id: string, used: Set<string>): string {
	const base = id;
	let suffix = 2;
	while (used.has(`${base}-${suffix}`)) suffix++;
	return `${base}-${suffix}`;
}

function findSpec(state: WorkspaceFile, tabId: string): WorkspaceTabSpec | undefined {
	for (const window of state.windows) {
		const tab = window.tabs.find(candidate => candidate.id === tabId);
		if (tab) return tab;
	}
	return undefined;
}

function activeSpec(state: WorkspaceFile): WorkspaceTabSpec | undefined {
	const window = state.windows.find(candidate => candidate.id === state.activeWindow) ?? state.windows[0];
	return window?.tabs.find(tab => tab.active) ?? window?.tabs[0];
}

function findTabByUrl(
	tabs: WorkspaceTabView[],
	windowId: number,
	group: WorkspaceGroupView | undefined,
	url: string,
): WorkspaceTabView | undefined {
	const wanted = comparableUrl(url);
	const candidates = tabs.filter(tab => tab.windowId === windowId && comparableUrl(tab.url) === wanted);
	return (
		candidates.find(tab => group !== undefined && tab.groupId === group.groupId) ??
		candidates.find(tab => tab.groupId === -1)
	);
}

function comparableUrl(url: string): string {
	try {
		return new URL(url).href;
	} catch {
		return url;
	}
}

function missingTabs(state: WorkspaceFile, seen: Set<string>): Array<{ window: string; tab: string; url: string }> {
	const missing: Array<{ window: string; tab: string; url: string }> = [];
	for (const window of state.windows) {
		for (const tab of window.tabs) {
			if (!seen.has(tab.id)) missing.push({ window: window.id, tab: tab.id, url: tab.url });
		}
	}
	return missing;
}

function colorFor(name: string): WorkspaceColor {
	let hash = 0;
	for (let index = 0; index < name.length; index++) hash = (hash * 31 + name.charCodeAt(index)) | 0;
	return WORKSPACE_COLORS[Math.abs(hash) % WORKSPACE_COLORS.length];
}

function parseJson(input: string, label: string): unknown {
	try {
		return JSON.parse(input);
	} catch {
		throw new WorkspaceError(`${label} is not valid JSON`, 400);
	}
}

async function readWorkspaceFile(file: string, name: string): Promise<WorkspaceFile | undefined> {
	let raw: unknown;
	try {
		raw = await Bun.file(file).json();
	} catch (error) {
		if (isEnoent(error)) return undefined;
		throw new WorkspaceError(
			`could not read workspace ${JSON.stringify(name)}: ${error instanceof Error ? error.message : String(error)}`,
			500,
		);
	}
	const state = normalizeWorkspaceState(raw, name);
	if (isRecord(raw) && typeof raw.updatedAt === "string") state.updatedAt = raw.updatedAt;
	return state;
}

async function readBindingsFile(file: string): Promise<WorkspaceBindingsFile> {
	let raw: unknown;
	try {
		raw = await Bun.file(file).json();
	} catch (error) {
		if (isEnoent(error)) return { version: 1, windows: {}, tabs: {} };
		throw new WorkspaceError(
			`could not read workspace bindings: ${error instanceof Error ? error.message : String(error)}`,
			500,
		);
	}
	if (!isRecord(raw) || !isRecord(raw.windows) || !isRecord(raw.tabs)) {
		return { version: 1, windows: {}, tabs: {} };
	}
	const windows: Record<string, WorkspaceWindowBinding> = {};
	const tabs: Record<string, WorkspaceTabBinding> = {};
	for (const [id, value] of Object.entries(raw.windows)) {
		if (!isRecord(value) || typeof value.chromeWindowId !== "number") continue;
		windows[id] = {
			chromeWindowId: value.chromeWindowId,
			...(typeof value.groupId === "number" ? { groupId: value.groupId } : {}),
		};
	}
	for (const [id, value] of Object.entries(raw.tabs)) {
		if (!isRecord(value) || typeof value.chromeTabId !== "number" || typeof value.chromeWindowId !== "number") {
			continue;
		}
		tabs[id] = {
			chromeTabId: value.chromeTabId,
			chromeWindowId: value.chromeWindowId,
			...(typeof value.groupId === "number" ? { groupId: value.groupId } : {}),
		};
	}
	return {
		version: 1,
		...(typeof raw.instanceId === "string" ? { instanceId: raw.instanceId } : {}),
		...(typeof raw.updatedAt === "string" ? { updatedAt: raw.updatedAt } : {}),
		windows,
		tabs,
	};
}
