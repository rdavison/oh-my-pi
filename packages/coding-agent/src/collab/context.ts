/**
 * The context slice `CollabController` and `CollabHost` consume.
 *
 * Interactive mode satisfies it through {@link interactiveCollabContext}; a
 * headless session owner (an RPC worker) implements it directly with no
 * rendering, dialogs, or status line of its own. Members the host only reads
 * through the interactive surface are named for their collab semantics here
 * (context occupancy, the collab status segment) so a headless implementation
 * does not have to fabricate TUI-shaped objects.
 */
import type { Settings } from "../config/settings";
import type { InteractiveModeContext, ShowStatusOptions } from "../modes/types";
import type { AgentSession } from "../session/agent-session";
import type { SessionManager } from "../session/session-manager";
import type { EventBus } from "../utils/event-bus";
import type { CollabGuestLink } from "./guest";
import type { CollabHost } from "./host";

export interface CollabHostContext {
	/** Session whose events and transcript entries the room mirrors. */
	readonly session: AgentSession;
	/** Owner of the session file: identity, replication snapshot, and the append chokepoint. */
	readonly sessionManager: SessionManager;
	/** Effective settings; `collab.*` values are read live, exactly as the TUI reads them. */
	readonly settings: Settings;
	/** Context-window occupancy guests render in their footer; percent is derived from these. */
	contextUsage(): { tokens: number; window: number };
	/** Show or update (`null` clears) the collab segment of the mode's status surface. */
	setCollabStatus(status: { role: "host"; participantCount: number } | null): void;
	/** Transient one-line notice: relay reconnects, auto-start failures, room teardown. */
	showStatus(message: string, options?: ShowStatusOptions): void;
	/** Refresh the steering/follow-up queue display after guest input lands in it. */
	updatePendingMessagesDisplay(): void;
	/** Process-scoped observability bus; subagent frames mirror from it when no tree bus exists. */
	eventBus?: EventBus;
	/** Session-tree bus carrying `task:subagent:*` frames; preferred over {@link eventBus}. */
	subagentEventBus?: EventBus;
	/** The collab guest that owns this session, if this process joined instead of hosting. */
	readonly collabGuest?: CollabGuestLink;
	/** The owned room; the controller installs and withdraws it as rooms start and stop. */
	collabHost?: CollabHost;
}

/**
 * Interactive mode's adapter: a live view of the mode, so a session switch or
 * settings edit is seen by the controller without rebuilding the context.
 */
export function interactiveCollabContext(mode: InteractiveModeContext): CollabHostContext {
	return {
		get session() {
			return mode.session;
		},
		get sessionManager() {
			return mode.sessionManager;
		},
		get settings() {
			return mode.settings;
		},
		get eventBus() {
			return mode.eventBus;
		},
		get subagentEventBus() {
			return mode.subagentEventBus;
		},
		get collabGuest() {
			return mode.collabGuest;
		},
		get collabHost() {
			return mode.collabHost;
		},
		set collabHost(host: CollabHost | undefined) {
			mode.collabHost = host;
		},
		contextUsage: () => {
			const context = mode.statusLine.facts().context;
			return { tokens: context.tokens, window: context.window };
		},
		setCollabStatus: status => mode.statusLine.setCollabStatus(status),
		showStatus: (message, options) => mode.showStatus(message, options),
		updatePendingMessagesDisplay: () => mode.updatePendingMessagesDisplay(),
	};
}
