/**
 * Runs the relay's RPCs against `chrome.debugger`, `chrome.tabs`, tab groups, downloads and the page overlay.
 */
import type {
	RelayRpcRequest,
	WorkspaceGroupSnapshot,
	WorkspaceWindowBounds,
} from "../../../coding-agent/src/tools/browser/relay/protocol";
import { pastForeignFrames } from "../foreign-frames";
import {
	enqueueGroupOp,
	groupRelayTabs,
	groupWorkspaceTabs,
	isNonEmpty,
	listWorkspaceGroups,
} from "./groups";
import { relayOverlay } from "./overlay-host";
import type { RelayLink } from "./relay";
import {
	allowAutomaticDownloads,
	downloadForTab,
	nameDownload,
	relayInitiatedDetachTabs,
	setDownloadNaming,
} from "./relay-events";
import {
	createWorkspaceWindow,
	focusTab,
	navigateTab,
	removeTab,
	snapshot,
	updateWorkspaceWindow,
} from "./tabs";

/** The window bounds an RPC carries; Chrome ignores fields left out. */
function windowBounds(request: WorkspaceWindowBounds): WorkspaceWindowBounds {
	const bounds: WorkspaceWindowBounds = {};
	if (typeof request.left === "number") bounds.left = request.left;
	if (typeof request.top === "number") bounds.top = request.top;
	if (typeof request.width === "number") bounds.width = request.width;
	if (typeof request.height === "number") bounds.height = request.height;
	return bounds;
}

/** Run one relay RPC; `origin` is the link epoch it came in on, which alone can carry its answer. */
export async function runRelayRpc(request: RelayRpcRequest, origin: RelayLink): Promise<unknown> {
	switch (request.op) {
		case "attach": {
			const attach = () => chrome.debugger.attach({ tabId: request.tabId }, "1.3");
			await (request.clearForeignFrames ? pastForeignFrames(request.tabId, attach) : attach());
			return {};
		}
		case "detach":
			relayInitiatedDetachTabs.add(request.tabId);
			try {
				await chrome.debugger.detach({ tabId: request.tabId });
				return {};
			} catch (error) {
				relayInitiatedDetachTabs.delete(request.tabId);
				throw error;
			}
		case "send": {
			const send = () =>
				chrome.debugger.sendCommand(
					request.sessionId ? { tabId: request.tabId, sessionId: request.sessionId } : { tabId: request.tabId },
					request.method,
					request.params,
				);
			return await (request.clearForeignFrames ? pastForeignFrames(request.tabId, send) : send());
		}
		case "createTab": {
			const tab = await chrome.tabs.create({
				url: request.url,
				active: request.active ?? true,
				...(request.windowId === undefined ? {} : { windowId: request.windowId }),
			});
			const snap = snapshot(tab);
			if (!snap) throw new Error("created tab has no id");
			// The relay failed this call when its link ended, so nobody learns this tab's id to close it later.
			if (!origin.open) void removeTab(snap.tabId).catch(() => {});
			return { tab: snap };
		}
		case "createWindow": {
			const created = await createWorkspaceWindow(request.url, request.focused, windowBounds(request));
			if (!origin.open) {
				for (const tab of created.tabs) {
					if (tab.id !== undefined) void removeTab(tab.id).catch(() => {});
				}
			}
			return {
				windowId: created.windowId,
				tabs: created.tabs.flatMap(tab => {
					const snap = snapshot(tab);
					return snap ? [snap] : [];
				}),
			};
		}
		case "updateWindow":
			await updateWorkspaceWindow(request.windowId, {
				...(request.focused === undefined ? {} : { focused: request.focused }),
				...windowBounds(request),
			});
			return {};
		case "removeWindow":
			await chrome.windows.remove(request.windowId);
			return {};
		case "removeTab":
			await removeTab(request.tabId);
			return {};
		case "activateTab":
			await focusTab(request.tabId);
			return {};
		case "navigateTab":
			return { tab: await navigateTab(request.tabId, request.action, request.url, request.timeoutMs) };
		case "group":
			return await enqueueGroupOp(() => groupRelayTabs(request.tabIds, request.title, request.color));
		case "groupWorkspace":
			return await enqueueGroupOp(() => groupWorkspaceTabs(request.tabIds, request.title, request.color));
		case "workspaceGroups": {
			const groups: WorkspaceGroupSnapshot[] = [];
			for (const group of await listWorkspaceGroups(request.titlePrefix)) {
				groups.push({
					groupId: group.groupId,
					windowId: group.windowId,
					title: group.title,
					color: group.color,
					tabs: group.tabs.flatMap(tab => {
						const snap = snapshot(tab);
						return snap ? [snap] : [];
					}),
				});
			}
			return { groups };
		}
		case "ungroup": {
			const { tabIds } = request;
			if (isNonEmpty(tabIds)) await enqueueGroupOp(() => chrome.tabs.ungroup(tabIds).catch(() => {}));
			return {};
		}
		case "allowDownloads":
			return await allowAutomaticDownloads(request.url);
		case "nameDownloads":
			setDownloadNaming(request.active);
			return {};
		case "nameDownload":
			nameDownload(request.downloadId, request.filename);
			return {};
		case "download":
			return await downloadForTab(request.tabId, request.url);
		case "overlay":
			return await relayOverlay(request.tabId, request.action);
	}
}
