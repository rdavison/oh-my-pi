/**
 * Contract: `runRpcMode` — the headless mode daemon-spawned omp workers run —
 * applies `collab.autoStart` itself. A spawned fixture worker must publish its
 * room to the local registry, refuse guest input until its command loop is
 * live, and withdraw the registry endpoint (not merely die behind liveness
 * filtering) on the normal stdin-EOF exit path.
 *
 * Each wiring call is guarded by its own observable: removing
 * `collabController.autoStart()` fails the registry-publication wait,
 * removing `startupComplete()` fails the guest-readiness probe (the gated
 * `resume` refusal never lifts), and removing the `shutdown()` in
 * `disposeAndExit` fails the goodbye-frame assertion (guests get a bare
 * socket kill with no `bye`).
 */
import { describe, expect, it } from "bun:test";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { readLines } from "@oh-my-pi/pi-utils";
import { importRoomKey } from "@oh-my-pi/pi-coding-agent/collab/crypto";
import { COLLAB_PROTO, type CollabFrame, parseCollabLink } from "@oh-my-pi/pi-coding-agent/collab/protocol";
import { listCollabHosts, resolveCollabHostLink } from "@oh-my-pi/pi-coding-agent/collab/registry";
import { CollabSocket } from "@oh-my-pi/pi-coding-agent/collab/relay-client";

const FIXTURE = path.join(import.meta.dir, "..", "fixtures", "headless-collab-rpc-agent.ts");

async function waitFor<T>(probe: () => Promise<T | undefined>, what: string, attempts = 150): Promise<T> {
	for (let attempt = 0; attempt < attempts; attempt++) {
		const value = await probe();
		if (value !== undefined) return value;
		await Bun.sleep(100);
	}
	throw new Error(`timed out waiting for ${what}`);
}

interface FixtureMeta {
	relayPort: number;
	sessionId: string;
}

async function readFixtureMeta(stderr: ReadableStream<Uint8Array>): Promise<FixtureMeta> {
	let relayPort: number | undefined;
	let sessionId: string | undefined;
	for await (const line of readLines(stderr)) {
		const text = new TextDecoder().decode(line);
		if (text.startsWith("COLLAB-RELAY ")) relayPort = Number(text.split(" ")[1]);
		else if (text.startsWith("COLLAB-SESSION ")) sessionId = text.split(" ")[1];
		if (relayPort !== undefined && sessionId !== undefined) return { relayPort, sessionId };
	}
	throw new Error("fixture exited before announcing its relay and session");
}

describe("headless collab RPC wiring", () => {
	it("runRpcMode auto-hosts, opens the room once its loop is live, and withdraws on exit", async () => {
		const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "omp-collabrpc-"));
		// The config root (registry, logs) is `$HOME/<config-dir>`; point HOME at
		// the scratch tree so the spawned worker's registry is fully isolated.
		const registryDir = path.join(tmp, ".omp", "run", "collab-hosts");
		const proc = Bun.spawn(["bun", FIXTURE], {
			cwd: tmp,
			stdin: "pipe",
			stdout: "pipe",
			stderr: "pipe",
			env: {
				...Bun.env,
				HOME: tmp,
				PI_CODING_AGENT_DIR: path.join(tmp, "agent"),
				OMP_CODING_AGENT_DIR: path.join(tmp, "agent"),
			},
		});
		let settled = false;
		try {
			const meta = await readFixtureMeta(proc.stderr);
			// Wiring call 1 — autoStart: the worker publishes its room to the registry.
			const listed = await waitFor(async () => {
				const hosts = await listCollabHosts({ dir: registryDir, timeoutMs: 2000 }).catch(() => []);
				return hosts.find(host => host.sessionId === meta.sessionId && host.access === "control");
			}, "registry publication");
			expect(listed.instanceId).toBeTruthy();

			const link = await resolveCollabHostLink(listed.instanceId, "control", {
				dir: registryDir,
				timeoutMs: 2000,
			});
			const fragment = link.url.slice(link.url.indexOf("#") + 1);
			const parsed = parseCollabLink(fragment);
			if ("error" in parsed) throw new Error(parsed.error);
			const socket = new CollabSocket({
				wsUrl: parsed.wsUrl,
				role: "guest",
				key: await importRoomKey(parsed.key),
			});
			const frames: CollabFrame[] = [];
			const waiters: ((frame: CollabFrame) => void)[] = [];
			socket.onFrame = frame => {
				const waiter = waiters.shift();
				if (waiter) waiter(frame);
				else frames.push(frame);
			};
			const writeToken = parsed.writeToken ? Buffer.from(parsed.writeToken).toString("base64url") : undefined;
			socket.onOpen = () => socket.send({ t: "hello", proto: COLLAB_PROTO, name: "writer", writeToken });
			socket.connect();
			const nextFrame = (): Promise<CollabFrame> => {
				const pending = frames.shift();
				if (pending) return Promise.resolve(pending);
				const { promise, resolve } = Promise.withResolvers<CollabFrame>();
				waiters.push(resolve);
				return promise;
			};
			expect((await nextFrame()).t).toBe("welcome");
			// Drain the welcome batch: its snapshot chunks end with final: true,
			// and they must not read as a resume reply below.
			for (let i = 0; i < 1000; i++) {
				const chunk = await nextFrame();
				if (chunk.t === "snapshot-chunk" && chunk.final) break;
			}

			// Wiring call 2 — startupComplete: a guest's gated `resume` is refused
			// with "until the host finishes starting up" until the loop is live.
			let opened = false;
			for (let attempt = 0; attempt < 100; attempt++) {
				socket.send({ t: "resume" });
				const frame = await Promise.race([
					nextFrame(),
					Bun.sleep(1000).then((): CollabFrame | undefined => undefined),
				]);
				// Ambient broadcasts (join notices, state, agents) follow the
				// welcome; only an error reply counts: the readiness refusal while
				// gated, a real resume outcome once the command loop opened the room.
				if (frame?.t === "error") {
					opened = !frame.message.includes("until the host finishes starting up");
					if (!opened) await Bun.sleep(100);
				}
			}
			expect(opened).toBe(true);

			// Wiring call 3 — shutdown on the normal exit path: stdin EOF runs
			// disposeAndExit, whose collab shutdown drains a goodbye to connected
			// guests before the socket dies, then withdraws the registry endpoint.
			// Removing the call leaves the guests a bare socket kill: no bye frame.
			proc.stdin.end();

			// Residual replies from the readiness probe (error frames) may still
			// be queued; the room's goodbye is the frame that matters.
			let farewell: CollabFrame | undefined;
			for (let i = 0; i < 20; i++) {
				const frame = await Promise.race([
					nextFrame(),
					Bun.sleep(30_000).then((): CollabFrame | undefined => undefined),
				]);
				if (frame === undefined) break;
				if (frame.t !== "error") {
					farewell = frame;
					break;
				}
			}
			expect(farewell?.t).toBe("bye");
			socket.close();
			await Promise.race([
				proc.exited,
				Bun.sleep(60_000).then(() => {
					throw new Error("worker did not exit on stdin EOF");
				}),
			]);
			settled = true;
			const leftover = (await fs.readdir(registryDir).catch(() => [] as string[])).filter(name =>
				name.endsWith(".json"),
			);
			expect(leftover).toEqual([]);
			expect(await listCollabHosts({ dir: registryDir, timeoutMs: 2000 }).catch(() => [])).toEqual([]);
		} finally {
			if (!settled) proc.kill(9);
			await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
		}
	}, 180_000);
});
