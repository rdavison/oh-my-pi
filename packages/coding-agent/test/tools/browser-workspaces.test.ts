import { afterEach, describe, expect, it } from "bun:test";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import {
	WorkspaceError,
	WorkspaceManager,
	normalizeWorkspaceState,
	normalizeWorkspaceUrl,
	type WorkspaceBrowser,
	type WorkspaceColor,
	type WorkspaceGroupView,
	type WorkspaceTabView,
} from "@oh-my-pi/pi-coding-agent/tools/browser/relay/workspaces";
import { startRelayServer, type RelayServer } from "@oh-my-pi/pi-coding-agent/tools/browser/relay/server";

const INSTANCE = "instance-1";

/** A small in-memory Chrome: windows, tabs, and the tab groups a workspace creates. */
class FakeWorkspaceBrowser implements WorkspaceBrowser {
	readonly tabMap = new Map<number, WorkspaceTabView>();
	readonly windows = new Map<number, Set<number>>();
	readonly groupMap = new Map<
		number,
		{ groupId: number; windowId: number; title: string; color: string; tabIds: Set<number> }
	>();
	readonly closed: string[] = [];
	readonly closedWindows: number[] = [];
	readonly navigations: Array<{ tabKey: string; url: string }> = [];
	readonly focusedWindows: number[] = [];
	/** Simulate Chrome opening its New Tab page beside the requested URL in a new window. */
	starterTab = false;
	#nextTab = 1;
	#nextWindow = 1;
	#nextGroup = 1;
	instance = INSTANCE;

	instanceId(): string {
		return this.instance;
	}

	tabs(_instanceId: string): WorkspaceTabView[] {
		return [...this.tabMap.values()];
	}

	async groups(_instanceId: string, titlePrefix: string): Promise<WorkspaceGroupView[]> {
		return [...this.groupMap.values()]
			.filter(group => group.title.startsWith(titlePrefix))
			.map(group => ({
				groupId: group.groupId,
				windowId: group.windowId,
				title: group.title,
				color: group.color,
				tabs: [...group.tabIds].flatMap(tabId => {
					const tab = this.tabMap.get(tabId);
					return tab ? [{ ...tab }] : [];
				}),
			}));
	}

	async createWindow(
		_instanceId: string,
		url: string,
		focused: boolean,
	): Promise<{ windowId: number; tabs: WorkspaceTabView[] }> {
		const windowId = this.#nextWindow++;
		this.windows.set(windowId, new Set());
		const tab = await this.createTab(_instanceId, windowId, url, true);
		const tabs = [tab];
		if (this.starterTab) {
			tabs.push(await this.createTab(_instanceId, windowId, "chrome://newtab/", false));
		}
		if (focused) this.focusedWindows.push(windowId);
		return { windowId, tabs };
	}

	async updateWindow(_instanceId: string, windowId: number, options: { focused?: boolean }): Promise<void> {
		if (options.focused) this.focusedWindows.push(windowId);
	}

	async closeWindow(_instanceId: string, windowId: number): Promise<void> {
		this.windows.delete(windowId);
		this.closedWindows.push(windowId);
	}

	async createTab(_instanceId: string, windowId: number, url: string, active: boolean): Promise<WorkspaceTabView> {
		const tabId = this.#nextTab++;
		const tab: WorkspaceTabView = {
			tabKey: `${INSTANCE}:${tabId}`,
			tabId,
			windowId,
			groupId: -1,
			url,
			title: url,
			active,
			discarded: false,
			pinned: false,
		};
		this.tabMap.set(tabId, tab);
		this.windows.get(windowId)?.add(tabId);
		if (active) await this.activateTab(tab.tabKey);
		return { ...tab };
	}

	async closeTab(tabKey: string): Promise<void> {
		const tab = [...this.tabMap.values()].find(candidate => candidate.tabKey === tabKey);
		if (!tab) return;
		this.tabMap.delete(tab.tabId);
		this.windows.get(tab.windowId)?.delete(tab.tabId);
		for (const group of this.groupMap.values()) group.tabIds.delete(tab.tabId);
		for (const [groupId, group] of this.groupMap) if (group.tabIds.size === 0) this.groupMap.delete(groupId);
		this.closed.push(tabKey);
	}

	async activateTab(tabKey: string): Promise<void> {
		const tab = [...this.tabMap.values()].find(candidate => candidate.tabKey === tabKey);
		if (!tab) throw new Error(`no tab ${tabKey}`);
		for (const other of this.tabMap.values()) {
			if (other.windowId === tab.windowId) other.active = other.tabId === tab.tabId;
		}
	}

	async navigateTab(tabKey: string, url: string): Promise<void> {
		const tab = [...this.tabMap.values()].find(candidate => candidate.tabKey === tabKey);
		if (!tab) throw new Error(`no tab ${tabKey}`);
		tab.url = url;
		tab.title = url;
		this.navigations.push({ tabKey, url });
	}

	async groupTabs(_instanceId: string, tabKeys: string[], title: string, color: WorkspaceColor): Promise<void> {
		const tabs = tabKeys.flatMap(key => {
			const tab = [...this.tabMap.values()].find(candidate => candidate.tabKey === key);
			return tab ? [tab] : [];
		});
		if (tabs.length === 0) return;
		const windowId = tabs[0].windowId;
		let group = [...this.groupMap.values()].find(
			candidate => candidate.title === title && candidate.windowId === windowId,
		);
		if (!group) {
			group = { groupId: this.#nextGroup++, windowId, title, color, tabIds: new Set() };
			this.groupMap.set(group.groupId, group);
		}
		for (const tab of tabs) {
			for (const other of this.groupMap.values()) other.tabIds.delete(tab.tabId);
			group.tabIds.add(tab.tabId);
			tab.groupId = group.groupId;
		}
	}

	async ungroupTabs(_instanceId: string, tabKeys: string[]): Promise<void> {
		for (const key of tabKeys) {
			const tab = [...this.tabMap.values()].find(candidate => candidate.tabKey === key);
			if (!tab) continue;
			for (const group of this.groupMap.values()) group.tabIds.delete(tab.tabId);
			tab.groupId = -1;
		}
		for (const [groupId, group] of this.groupMap) if (group.tabIds.size === 0) this.groupMap.delete(groupId);
	}
}

let tempDirs: string[] = [];
let servers: RelayServer[] = [];

async function workspaceDir(): Promise<string> {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "omp-workspaces-"));
	tempDirs.push(dir);
	return dir;
}

afterEach(async () => {
	for (const server of servers) server.stop();
	servers = [];
	for (const dir of tempDirs) await fs.rm(dir, { recursive: true, force: true });
	tempDirs = [];
});

describe("browser workspaces", () => {
	it("creates a Chrome window, tab, and group from desired state", async () => {
		const browser = new FakeWorkspaceBrowser();
		const manager = new WorkspaceManager({ browser, dir: await workspaceDir() });
		const snapshot = await manager.sync("frontend", {
			windows: [{ id: "main", tabs: [{ id: "app", url: "http://localhost:3000", active: true }] }],
		});
		expect(browser.tabs(INSTANCE)).toHaveLength(1);
		expect(browser.tabs(INSTANCE)[0]?.url).toBe("http://localhost:3000/");
		expect([...browser.groupMap.values()][0]?.title).toBe("omp:ws:frontend:main");
		expect(snapshot.observed?.windows[0]?.tabs[0]?.specId).toBe("app");
		expect(snapshot.missing).toEqual([]);
	});

	it("drops Chrome's starter New Tab from a newly created workspace window", async () => {
		const browser = new FakeWorkspaceBrowser();
		browser.starterTab = true;
		const manager = new WorkspaceManager({ browser, dir: await workspaceDir() });
		await manager.sync("frontend", {
			windows: [{ id: "main", tabs: [{ id: "app", url: "https://example.com" }] }],
		});
		expect(browser.tabs(INSTANCE)).toHaveLength(1);
		expect(browser.tabs(INSTANCE)[0]?.url).toBe("https://example.com/");
		expect(browser.closed).toHaveLength(2);
	});

	it("reuses bound tabs across syncs and additions instead of duplicating them", async () => {
		const browser = new FakeWorkspaceBrowser();
		const manager = new WorkspaceManager({ browser, dir: await workspaceDir() });
		await manager.sync("frontend", {
			windows: [{ id: "main", tabs: [{ id: "app", url: "http://localhost:3000" }] }],
		});
		const tabId = browser.tabs(INSTANCE)[0]?.tabId;
		await manager.sync("frontend");
		expect(browser.tabs(INSTANCE)).toHaveLength(1);
		expect(browser.tabs(INSTANCE)[0]?.tabId).toBe(tabId);

		const opened = await manager.open("frontend", { url: "http://localhost:3000/docs" });
		expect(opened.tabId).toBeTruthy();
		expect(browser.tabs(INSTANCE)).toHaveLength(2);
		expect([...browser.groupMap.values()][0]?.tabIds.size).toBe(2);
	});

	it("adopts a user's navigation of a bound tab without creating a replacement", async () => {
		const browser = new FakeWorkspaceBrowser();
		const manager = new WorkspaceManager({ browser, dir: await workspaceDir() });
		await manager.sync("frontend", {
			windows: [{ id: "main", tabs: [{ id: "app", url: "http://localhost:3000" }] }],
		});
		const live = browser.tabs(INSTANCE)[0]!;
		live.url = "http://localhost:3000/settings";
		const snapshot = await manager.sync("frontend");
		expect(browser.tabs(INSTANCE)).toHaveLength(1);
		expect(snapshot.observed?.windows[0]?.tabs[0]?.url).toBe("http://localhost:3000/settings");
	});

	it("navigates a workspace tab explicitly and records the new desired URL", async () => {
		const browser = new FakeWorkspaceBrowser();
		const manager = new WorkspaceManager({ browser, dir: await workspaceDir() });
		const opened = await manager.open("frontend", { url: "http://localhost:3000" });
		const snapshot = await manager.nav("frontend", { tab: opened.tabId, url: "http://localhost:3000/settings" });
		expect(browser.navigations).toEqual([
			{ tabKey: browser.tabs(INSTANCE)[0]!.tabKey, url: "http://localhost:3000/settings" },
		]);
		expect(snapshot.desired.windows[0]?.tabs[0]?.url).toBe("http://localhost:3000/settings");
	});

	it("focuses a workspace tab and closes one or all tabs", async () => {
		const browser = new FakeWorkspaceBrowser();
		const manager = new WorkspaceManager({ browser, dir: await workspaceDir() });
		const first = await manager.open("frontend", { url: "http://localhost:3000" });
		const second = await manager.open("frontend", { url: "http://localhost:3000/docs" });
		const snapshot = await manager.get("frontend");
		const observed = snapshot.observed?.windows[0]?.tabs ?? [];
		const firstTab = observed.find(tab => tab.specId === first.tabId);
		const secondTab = observed.find(tab => tab.specId === second.tabId);
		expect(firstTab?.tabId).toBeDefined();
		expect(secondTab?.tabId).toBeDefined();

		await manager.focus("frontend", { tab: first.tabId });
		expect(browser.tabMap.get(firstTab!.tabId)?.active).toBe(true);

		const closedBefore = browser.closed.length;
		await manager.close("frontend", { tab: second.tabId });
		expect(browser.closed.slice(closedBefore)).toEqual([secondTab!.tabKey]);
		expect((await manager.get("frontend")).desired.windows[0]?.tabs).toHaveLength(1);

		await manager.close("frontend", { all: true });
		expect(browser.tabs(INSTANCE)).toHaveLength(0);
		expect(browser.windows.size).toBe(0);
		expect(browser.closedWindows).toHaveLength(1);
		expect((await manager.get("frontend")).desired.windows).toEqual([]);
	});

	it("prunes tabs the desired state no longer names only when asked", async () => {
		const browser = new FakeWorkspaceBrowser();
		const manager = new WorkspaceManager({ browser, dir: await workspaceDir() });
		await manager.sync("frontend", {
			windows: [{ id: "main", tabs: [{ id: "app", url: "http://localhost:3000" }] }],
		});
		const group = [...browser.groupMap.values()][0]!;
		const extra = await browser.createTab(INSTANCE, group.windowId, "http://localhost:3000/extra", false);
		await browser.groupTabs(INSTANCE, [extra.tabKey], group.title, "blue");
		await manager.sync("frontend");
		expect(browser.tabs(INSTANCE)).toHaveLength(2);
		await manager.sync("frontend", undefined, { prune: true });
		expect(browser.tabs(INSTANCE)).toHaveLength(1);
		expect(browser.tabs(INSTANCE)[0]?.url).toBe("http://localhost:3000/");
	});

	it("closes workspace-group tabs even when the bindings file is missing", async () => {
		const dir = await workspaceDir();
		const browser = new FakeWorkspaceBrowser();
		const manager = new WorkspaceManager({ browser, dir });
		await manager.sync("frontend", {
			windows: [{ id: "main", tabs: [{ id: "app", url: "http://localhost:3000" }] }],
		});
		await fs.rm(path.join(dir, "frontend.observed.json"));
		await manager.close("frontend", { all: true });
		expect(browser.tabs(INSTANCE)).toHaveLength(0);
		expect(browser.windows.size).toBe(0);
	});

	it("refuses to apply a populated workspace to a different Chrome install", async () => {
		const dir = await workspaceDir();
		const first = new FakeWorkspaceBrowser();
		await new WorkspaceManager({ browser: first, dir }).open("frontend", { url: "http://localhost:3000" });
		const second = new FakeWorkspaceBrowser();
		second.instance = "another-instance";
		const other = new WorkspaceManager({ browser: second, dir });
		await expect(other.sync("frontend")).rejects.toThrow(/belongs to Chrome instance/);
		expect(second.tabs("another-instance")).toHaveLength(0);
	});

	it("persists state and bindings across managers", async () => {
		const dir = await workspaceDir();
		const browser = new FakeWorkspaceBrowser();
		const first = new WorkspaceManager({ browser, dir });
		await first.open("frontend", { url: "http://localhost:3000" });
		const second = new WorkspaceManager({ browser, dir });
		const snapshot = await second.get("frontend");
		expect(snapshot.desired.windows[0]?.tabs).toHaveLength(1);
		await second.sync("frontend");
		expect(browser.tabs(INSTANCE)).toHaveLength(1);
	});

	it("validates names, URLs, and duplicate window ids", async () => {
		expect(() => normalizeWorkspaceState({ windows: [] }, "Bad Name")).toThrow(WorkspaceError);
		expect(() => normalizeWorkspaceUrl("javascript:alert(1)")).toThrow(WorkspaceError);
		expect(() => normalizeWorkspaceUrl("")).toThrow(WorkspaceError);
		expect(normalizeWorkspaceUrl("localhost:3000")).toBe("http://localhost:3000/");
		expect(() =>
			normalizeWorkspaceState(
				{
					windows: [
						{ id: "main", tabs: [] },
						{ id: "main", tabs: [] },
					],
				},
				"frontend",
			),
		).toThrow(/duplicate window id/);
	});

	it("serves workspace state over the relay HTTP API and rejects browser origins", async () => {
		const browser = new FakeWorkspaceBrowser();
		const manager = new WorkspaceManager({ browser, dir: await workspaceDir() });
		const server = startRelayServer({ port: 0, group: false, workspaceManager: manager });
		servers.push(server);
		const base = `http://127.0.0.1:${server.port}`;
		const opened = await fetch(`${base}/omp/workspaces/frontend/open`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ url: "localhost:3000" }),
		});
		expect(opened.status).toBe(200);
		const body = (await opened.json()) as { name: string; tabId: string; observed: { windows: unknown[] } };
		expect(body.name).toBe("frontend");
		expect(body.tabId).toBeTruthy();
		expect(body.observed.windows).toHaveLength(1);

		const list = await fetch(`${base}/omp/workspaces`);
		expect(list.status).toBe(200);
		expect(((await list.json()) as { workspaces: Array<{ name: string }> }).workspaces[0]?.name).toBe("frontend");

		const forbidden = await fetch(`${base}/omp/workspaces/frontend`, { headers: { origin: "https://evil.test" } });
		expect(forbidden.status).toBe(403);
	});
});
