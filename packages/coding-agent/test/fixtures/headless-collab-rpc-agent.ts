/**
 * Standalone headless RPC worker for the collab wiring test: a real
 * `runRpcMode` process that must auto-host over collab, with a minimal
 * in-process relay so the test's guest can join over real loopback sockets.
 *
 * Prints `COLLAB-RELAY <port>` and `COLLAB-SESSION <sessionId>` to stderr
 * (stdout is the RPC protocol channel), then runs until stdin closes; EOF
 * takes the normal dispose path, whose collab shutdown says goodbye to
 * connected guests and withdraws the room from the registry.
 * Model requests are forbidden: no prompt is ever dispatched.
 */
import * as path from "node:path";
import { Agent } from "@oh-my-pi/pi-agent-core";
import { getBundledModel } from "@oh-my-pi/pi-catalog/models";
import { rewriteEnvelopePeer, unpackEnvelope } from "@oh-my-pi/pi-coding-agent/collab/protocol";
import { ModelRegistry } from "@oh-my-pi/pi-coding-agent/config/model-registry";
import { Settings } from "@oh-my-pi/pi-coding-agent/config/settings";
import { runRpcMode } from "@oh-my-pi/pi-coding-agent/modes/rpc/rpc-mode";
import { AgentSession } from "@oh-my-pi/pi-coding-agent/session/agent-session";
import { AuthStorage } from "@oh-my-pi/pi-coding-agent/session/auth-storage";
import { convertToLlm } from "@oh-my-pi/pi-coding-agent/session/messages";
import { SessionManager } from "@oh-my-pi/pi-coding-agent/session/session-manager";

// Minimal single-room relay speaking the omp-collab-relay forwarding contract
// (same as the in-suite relay of steer-queue.test.ts): the host socket
// broadcasts peer-0 envelopes and targets others; guest envelopes are
// rewritten to the sender's peer id and forwarded to the host.
interface RelayData {
	role: "host" | "guest";
	peerId: number;
}
type RelaySocket = Bun.ServerWebSocket<RelayData>;
let relayHost: RelaySocket | null = null;
const relayGuests = new Map<number, RelaySocket>();
let nextPeerId = 1;
const server = Bun.serve({
	port: 0,
	fetch(req, srv): Response | undefined {
		const role = new URL(req.url).searchParams.get("role") === "host" ? "host" : "guest";
		const data: RelayData = { role, peerId: 0 };
		if (srv.upgrade(req, { data })) return undefined;
		return new Response("upgrade failed", { status: 400 });
	},
	websocket: {
		open(ws: RelaySocket): void {
			if (ws.data.role === "host") {
				relayHost = ws;
				return;
			}
			ws.data.peerId = nextPeerId++;
			relayGuests.set(ws.data.peerId, ws);
			relayHost?.send(JSON.stringify({ t: "peer-joined", peer: ws.data.peerId }));
		},
		message(ws: RelaySocket, message: string | Buffer): void {
			if (typeof message === "string") return;
			const bytes = new Uint8Array(message);
			if (ws.data.role === "host") {
				const envelope = unpackEnvelope(bytes);
				if (!envelope) return;
				if (envelope.peerId === 0) {
					for (const guest of relayGuests.values()) guest.send(bytes);
				} else {
					relayGuests.get(envelope.peerId)?.send(bytes);
				}
				return;
			}
			rewriteEnvelopePeer(bytes, ws.data.peerId);
			relayHost?.send(bytes);
		},
		close(ws: RelaySocket): void {
			if (ws.data.role === "guest") {
				relayGuests.delete(ws.data.peerId);
				relayHost?.send(JSON.stringify({ t: "peer-left", peer: ws.data.peerId }));
			}
		},
	},
});
process.stderr.write(`COLLAB-RELAY ${server.port}\n`);

const cwd = process.cwd();
const authStorage = await AuthStorage.create(path.join(cwd, "auth.db"));
const modelRegistry = new ModelRegistry(authStorage, path.join(cwd, "models.yml"));
const sessionManager = SessionManager.inMemory(cwd);
process.stderr.write(`COLLAB-SESSION ${sessionManager.getSessionId()}\n`);
const agent = new Agent({
	initialState: { model: getBundledModel("anthropic", "claude-sonnet-4-5")!, systemPrompt: [], tools: [] },
	convertToLlm,
	streamFn: () => {
		throw new Error("headless-collab-rpc-agent must not call a model");
	},
});
const session = new AgentSession({
	agent,
	sessionManager,
	settings: Settings.isolated({
		"collab.autoStart": "control",
		"collab.relayUrl": `ws://localhost:${server.port}`,
		"collab.webUrl": "https://collab.example",
		"compaction.enabled": false,
	}),
	modelRegistry,
});
await runRpcMode(session);
