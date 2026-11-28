/**
 * Contract: a headless session owner (an RPC worker) hosts through
 * `HeadlessCollabContext` + `CollabController` exactly as the TUI does — the
 * room publishes to the local registry so `omp collab list` finds it, a
 * writer's prompt reaches the session, an ask settles on the first guest
 * answer while the local (RPC client) side never blocks the room, and
 * shutdown withdraws the registry entry — all with no rendering, dialogs, or
 * status line.
 */
import { afterEach, beforeEach, describe, expect, it, type Mock, spyOn } from "bun:test";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { importRoomKey } from "@oh-my-pi/pi-coding-agent/collab/crypto";
import { CollabController } from "@oh-my-pi/pi-coding-agent/collab/controller";
import { HeadlessCollabContext, raceCollabGuestUi } from "@oh-my-pi/pi-coding-agent/collab/headless-context";
import type { CollabHost } from "@oh-my-pi/pi-coding-agent/collab/host";
import { COLLAB_PROTO, type CollabFrame, parseCollabLink } from "@oh-my-pi/pi-coding-agent/collab/protocol";
import * as registry from "@oh-my-pi/pi-coding-agent/collab/registry";
import { CollabSocket } from "@oh-my-pi/pi-coding-agent/collab/relay-client";
import { Settings } from "@oh-my-pi/pi-coding-agent/config/settings";
import type { AgentSession } from "@oh-my-pi/pi-coding-agent/session/agent-session";
import type { SessionManager } from "@oh-my-pi/pi-coding-agent/session/session-manager";
import * as utils from "@oh-my-pi/pi-utils";
import { FakeWebSocket, installInMemoryRelay, uninstallInMemoryRelay } from "./helpers/in-memory-relay";

const RELAY_URL = "ws://localhost:8788";
const WEB_URL = "https://collab.example";

interface HeadlessState {
	sessionId: string;
	/** Guest prompts the headless session received. */
	prompts: string[];
	/** Resolves each time a guest prompt is forwarded into the session. */
	prompted: (() => void)[];
}

function makeHeadlessHarness(autoStart: "off" | "view" | "control"): {
	context: HeadlessCollabContext;
	controller: CollabController;
	state: HeadlessState;
} {
	const state: HeadlessState = { sessionId: `sess-${crypto.randomUUID()}`, prompts: [], prompted: [] };
	const session = {
		isStreaming: false,
		isAborting: false,
		queuedMessageCount: 0,
		hasInterruptibleInput: false,
		sessionName: "headless-worker",
		model: { provider: "test-provider", id: "test-model" },
		thinkingLevel: undefined,
		isSessionTransitioning: false,
		waitForSessionTransition: () => Promise.resolve(),
		getContextUsage: () => ({ tokens: 512, contextWindow: 1024, percent: 50 }),
		subscribe: () => () => {},
		emitNotice: () => {},
		promptCustomMessage: (message: { content: unknown }) => {
			state.prompts.push(String(message.content));
			state.prompted.shift()?.();
			return Promise.resolve();
		},
		abort: () => Promise.resolve(),
		resume: () => Promise.resolve(),
		registerSessionChangeCallback: () => () => {},
		state: { model: undefined },
	};
	const sessionManager = {
		getSessionId: () => state.sessionId,
		getCwd: () => "/tmp/collab-headless-test",
		snapshotForReplication: () => ({
			header: {
				type: "session",
				id: state.sessionId,
				timestamp: "2026-11-27T00:00:00Z",
				cwd: "/tmp/collab-headless-test",
			},
			entries: [],
		}),
		onEntryAppended: undefined,
		onPersistenceNotice: () => () => {},
	};
	const context = new HeadlessCollabContext({
		session: session as unknown as AgentSession,
		sessionManager: sessionManager as unknown as SessionManager,
		settings: Settings.isolated({
			"collab.autoStart": autoStart,
			"collab.relayUrl": RELAY_URL,
			"collab.webUrl": WEB_URL,
		}),
	});
	return { context, controller: new CollabController(context), state };
}

/** Join `host`'s room as a writer; `frames` collects guest-received frames. */
async function joinWriter(
	host: CollabHost,
	frames: CollabFrame[],
): Promise<{ socket: CollabSocket; nextFrame(): Promise<CollabFrame> }> {
	const parsed = parseCollabLink(host.link);
	if ("error" in parsed) throw new Error(parsed.error);
	const writeToken = parsed.writeToken ? Buffer.from(parsed.writeToken).toString("base64url") : undefined;
	const socket = new CollabSocket({ wsUrl: parsed.wsUrl, role: "guest", key: await importRoomKey(parsed.key) });
	const waiters: ((frame: CollabFrame) => void)[] = [];
	socket.onFrame = frame => {
		const waiter = waiters.shift();
		if (waiter) waiter(frame);
		else frames.push(frame);
	};
	socket.onOpen = () => socket.send({ t: "hello", proto: COLLAB_PROTO, name: "writer", writeToken });
	const nextFrame = (): Promise<CollabFrame> => {
		const pending = frames.shift();
		if (pending) return Promise.resolve(pending);
		const { promise, resolve } = Promise.withResolvers<CollabFrame>();
		waiters.push(resolve);
		return promise;
	};
	socket.connect();
	const welcome = await nextFrame();
	if (welcome.t !== "welcome") throw new Error(`expected welcome, got ${welcome.t}`);
	return { socket, nextFrame };
}
let tmp: string;
let configRootSpy: Mock<typeof utils.getConfigRootDir>;
let publishSpy: Mock<typeof registry.publishCollabHost>;
let sockets: FakeWebSocket[] = [];

beforeEach(async () => {
	tmp = await fs.mkdtemp(path.join(os.tmpdir(), "omp-collabheadless-"));
	utils.setAgentDir(path.join(tmp, "agent"));
	installInMemoryRelay();
	configRootSpy = spyOn(utils, "getConfigRootDir").mockReturnValue(tmp);
	sockets = [];
	const Capturing = class extends FakeWebSocket {
		constructor(url: string) {
			super(url);
			sockets.push(this);
		}
	};
	globalThis.WebSocket = Capturing as unknown as typeof WebSocket;
	const real = registry.publishCollabHost;
	publishSpy = spyOn(registry, "publishCollabHost").mockImplementation((source, options) =>
		real(source, { ...options, dir: tmp }),
	);
});

afterEach(async () => {
	for (const socket of sockets.splice(0)) socket.close();
	uninstallInMemoryRelay();
	configRootSpy?.mockRestore();
	publishSpy?.mockRestore();
	utils.__resetDirsFromEnvForTests();
	await fs.rm(tmp, { recursive: true, force: true });
});

describe("headless collab hosting", () => {
	it("auto-starts per collab.autoStart, publishes to the registry, and forwards a writer's prompt", async () => {
		const { context, controller, state } = makeHeadlessHarness("control");
		controller.autoStart();
		await controller.idle();
		// The worker opens the room for guest input once its command loop is live.
		controller.startupComplete();
		const host = context.collabHost;
		expect(host).toBeDefined();
		// The room is discoverable by `omp collab list` through the local registry.
		const hosts = await registry.listCollabHosts({ dir: tmp });
		expect(hosts.some(entry => entry.sessionId === state.sessionId && entry.access === "control")).toBe(true);
		// Guest footer context comes from the headless session's live usage.
		expect(host!.sessionId).toBe(state.sessionId);

		const frames: CollabFrame[] = [];
		const guest = await joinWriter(host!, frames);
		try {
			const promptArrived = Promise.withResolvers<void>();
			state.prompted.push(promptArrived.resolve);
			guest.socket.send({ t: "prompt", text: "run the deploy" });
			await promptArrived.promise;
			expect(state.prompts.join(" ")).toContain("run the deploy");
		} finally {
			guest.socket.close();
			await controller.shutdown("test done");
		}
		// Shutdown withdraws the registry entry: no stale host for a dead worker.
		expect(await registry.listCollabHosts({ dir: tmp })).toEqual([]);
	});

	it("does not host when collab.autoStart is off", async () => {
		const { context, controller } = makeHeadlessHarness("off");
		controller.autoStart();
		await controller.idle();
		expect(context.collabHost).toBeUndefined();
		expect(await registry.listCollabHosts({ dir: tmp })).toEqual([]);
		await controller.shutdown("test done");
	});

	it("settles an ask on the first guest answer while the local answer never blocks the room", async () => {
		const { context, controller } = makeHeadlessHarness("control");
		controller.autoStart();
		await controller.idle();
		const host = context.collabHost!;
		const frames: CollabFrame[] = [];
		const guest = await joinWriter(host, frames);
		try {
			// The RPC client's own answer: held, never settles first.
			const localAnswer = Promise.withResolvers<string | undefined>();
			const ask = raceCollabGuestUi(
				host,
				{ kind: "select", title: "Deploy to production?", options: ["Yes", "No"] },
				undefined,
				() => localAnswer.promise,
			);
			let request: CollabFrame | undefined;
			for (let attempt = 0; attempt < 20 && request === undefined; attempt++) {
				const frame = await guest.nextFrame();
				if (frame.t === "ui-request") request = frame;
			}
			if (!request || request.t !== "ui-request") throw new Error("ui-request never arrived");
			// First answer wins: the guest's "Yes" settles before the local side.
			guest.socket.send({ t: "ui-response", reqId: request.request.reqId, value: "Yes" });
			expect(await ask).toBe("Yes");
			// A late second answer from another writer cannot change the settled ask.
			const late = await guest.nextFrame();
			expect(late.t).toBe("ui-request-end");
		} finally {
			guest.socket.close();
			await controller.shutdown("test done");
		}
	});

	it("leaves the local answer standing when the room ends mid-ask", async () => {
		const { context, controller } = makeHeadlessHarness("control");
		controller.autoStart();
		await controller.idle();
		const host = context.collabHost!;
		const frames: CollabFrame[] = [];
		const guest = await joinWriter(host, frames);
		try {
			const localAnswer = Promise.withResolvers<string | undefined>();
			const ask = raceCollabGuestUi(
				host,
				{ kind: "select", title: "Deploy to production?", options: ["Yes", "No"] },
				undefined,
				() => localAnswer.promise,
			);
			// The room ends while the ask is pending: the guest path settles
			// unavailable, and the local (RPC client) answer must win by default.
			await controller.stop("room ended");
			localAnswer.resolve("No");
			expect(await ask).toBe("No");
		} finally {
			guest.socket.close();
			await controller.shutdown("test done");
		}
	});

	it("mirrors the headless session's context occupancy for the guest footer", async () => {
		const { context, controller } = makeHeadlessHarness("off");
		controller.autoStart();
		expect(context.contextUsage()).toEqual({ tokens: 512, window: 1024 });
		// Display-facing members are inert, not throwing.
		context.setCollabStatus({ role: "host", participantCount: 2 });
		context.setCollabStatus(null);
		context.showStatus("relay connection lost, reconnecting…");
		context.updatePendingMessagesDisplay();
		await controller.shutdown("test done");
	});
});
