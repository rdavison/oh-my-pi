/**
 * {@link CollabHostContext} for a headless session owner (an RPC worker): the
 * process owns a real `AgentSession` and `SessionManager`, but has no
 * rendering, dialogs, or status line of its own. Events, entries, and state
 * broadcast through the room exactly as the TUI's do; the display-facing
 * members are inert, and notices go to the log instead of a transcript.
 */
import { logger } from "@oh-my-pi/pi-utils";
import type { Settings } from "../config/settings";
import type { CollabUiRequestDraft } from "@oh-my-pi/pi-wire";
import type { AgentSession } from "../session/agent-session";
import type { SessionManager } from "../session/session-manager";
import type { EventBus } from "../utils/event-bus";
import type { CollabHostContext } from "./context";
import type { CollabHost } from "./host";
import type { CollabGuestLink } from "./guest";

export interface HeadlessCollabContextOptions {
	readonly session: AgentSession;
	readonly sessionManager: SessionManager;
	readonly settings: Settings;
	readonly eventBus?: EventBus;
	readonly subagentEventBus?: EventBus;
}

export class HeadlessCollabContext implements CollabHostContext {
	readonly session: AgentSession;
	readonly sessionManager: SessionManager;
	readonly settings: Settings;
	/** A headless owner only ever hosts; the guest join path has no headless mode. */
	readonly collabGuest: CollabGuestLink | undefined = undefined;
	eventBus?: EventBus;
	subagentEventBus?: EventBus;
	collabHost: CollabHost | undefined;

	constructor(options: HeadlessCollabContextOptions) {
		this.session = options.session;
		this.sessionManager = options.sessionManager;
		this.settings = options.settings;
		this.eventBus = options.eventBus;
		this.subagentEventBus = options.subagentEventBus;
	}

	/** Same source as the status line's context facts: live usage, model window fallback. */
	contextUsage(): { tokens: number; window: number } {
		const usage = this.session.getContextUsage();
		const model = this.session.state.model ?? this.session.model;
		return {
			tokens: usage?.tokens ?? 0,
			window: usage?.contextWindow ?? model?.contextWindow ?? 0,
		};
	}

	/** No status surface exists headless; the guest footer renders the broadcast state. */
	setCollabStatus(_status: { role: "host"; participantCount: number } | null): void {}

	/** Relay reconnects and room teardown notices go to the log, never the protocol channel. */
	showStatus(message: string): void {
		logger.info(message);
	}

	/** No queue display exists headless; queued guest input still mirrors as session state. */
	updatePendingMessagesDisplay(): void {}
}

/**
 * Race a collab guest against the owning mode's own answer for a dialog both
 * can settle. First answer wins: a guest answer aborts the local ask, a local
 * answer aborts the guest's, and an `unavailable` room (teardown, relay drop,
 * no writer) leaves the local answer standing. Mirrors the interactive
 * controller's `#raceCollabDialog` for headless dialogs.
 */
export async function raceCollabGuestUi(
	host: CollabHost | undefined,
	draft: CollabUiRequestDraft,
	signal: AbortSignal | undefined,
	local: (signal: AbortSignal | undefined) => Promise<string | undefined>,
): Promise<string | undefined> {
	if (!host) return local(signal);
	const localAbort = new AbortController();
	const remoteAbort = new AbortController();
	const remote = host.requestGuestUi(
		draft,
		signal ? AbortSignal.any([signal, remoteAbort.signal]) : remoteAbort.signal,
		{
			retainOnReconnect: true,
		},
	);
	if (!remote) return local(signal);
	type Winner = { source: "local" | "guest"; value: string | undefined };
	const localWinner = local(signal ? AbortSignal.any([signal, localAbort.signal]) : localAbort.signal).then(
		(value): Winner => ({ source: "local", value }),
	);
	const remoteWinner: Promise<Winner> = remote.then(result =>
		result.kind === "answered" ? { source: "guest", value: result.value } : localWinner,
	);
	const winner = await Promise.race([localWinner, remoteWinner]);
	if (winner.source === "guest") localAbort.abort();
	else remoteAbort.abort();
	return winner.value;
}
