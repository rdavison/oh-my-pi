/**
 * HTTP + WebSocket server for the browser relay, bound to loopback only (whatever reaches it drives the user's browser).
 * Impersonates Chrome's CDP discovery so clients connect with a plain `browserURL`:
 * - `GET /json/version` → 200 with `webSocketDebuggerUrl` once an extension said hello, else 503; both name
 *   `ompRelayInstance`. `GET /json` / `/json/list` → page targets.
 * - `WS /cdp` → CDP clients (`?claim=<targetId>` from an omp tab worker); `WS /ext` → other browsers' native hosts.
 * - `POST /omp/extensions/recheck`, `POST /omp/relay/restart` → install-sync and upgrade hooks for the omp CLI.
 */
import { macOSFrontApp } from "@oh-my-pi/pi-natives";
import { parseFlag } from "@oh-my-pi/pi-utils";
import { VERSION } from "@oh-my-pi/pi-utils/dirs";
import { RelayBridge } from "./bridge";
import { extensionIdForPath, installedRelayExtensionStamp } from "./extension-files";
import { readRelayInstalls, registeredRelayExtensionIds, syncRelayInstalls } from "./installs";
import { RELAY_RECHECK_PATH, RELAY_RESTART_PATH } from "./protocol";
import { WorkspaceError, WorkspaceManager } from "./workspaces";

/** Options for {@link startRelayServer}. */
export interface RelayServerOptions {
	port: number;
	/** Accept the browser only over its chat native messaging port. */
	chatOnly?: boolean;
	/** A `POST /omp/relay/restart`; returns whether the server is going away. Absent, every restart is refused. */
	onRestart?(request: { version: string; idleOnly: boolean }): boolean;
	/** Group tabs the agent actively drives under one per-window Chrome tab group (default on); `false` disables. */
	group?: boolean | { title: string; color: string };
	/** Override the shared extension install registry, for isolated relays. */
	installRegistryFile?: string;
	/** Workspace state directory override, for isolated relays and tests. */
	workspaceDir?: string;
	/** Workspace manager override, for tests that do not need a live extension. */
	workspaceManager?: WorkspaceManager;
	log?: (message: string, data?: Record<string, unknown>) => void;
}

/** `chrome-extension://<id>` → `<id>`. */
const EXTENSION_ORIGIN = /^chrome-extension:\/\/([a-p]{32})$/;

/** A running relay server. */
export interface RelayServer {
	bridge: RelayBridge;
	workspace: WorkspaceManager;
	port: number;
	stop(): void;
}

/** `extensionId`: what an `ext` upgrade's `Origin` named; `claim`: the target an omp tab worker drives. */
interface SocketData {
	role: "cdp" | "ext";
	connId?: number;
	extensionId?: string;
	claim?: string;
}

type RelayWebSocket = Bun.ServerWebSocket<SocketData>;

const WS_KEEPALIVE_MS = 30_000;
/** Screenshots travel base64-encoded through both websocket legs. */
const MAX_PAYLOAD_BYTES = 256 * 1024 * 1024;
const DEFAULT_GROUP = { title: "omp", color: "cyan" } as const;

/** Read a workspace request body as a plain object. */
async function workspaceBody(req: Request): Promise<Record<string, unknown>> {
	let body: unknown;
	try {
		body = await req.json();
	} catch {
		throw new WorkspaceError("workspace request body must be JSON", 400);
	}
	if (body === null || typeof body !== "object" || Array.isArray(body)) {
		throw new WorkspaceError("workspace request body must be an object", 400);
	}
	return body as Record<string, unknown>;
}

/**
 * `GET|POST /omp/workspaces…`: list, read, and mutate browser workspaces. The routes follow `/cdp`'s
 * origin rule: a browser page can never reach them. A request without JSON input still works for `GET`.
 */
async function handleWorkspaceRequest(
	workspace: WorkspaceManager,
	req: Request,
	path: string,
	origin: string | null,
): Promise<Response | undefined> {
	if (path !== "/omp/workspaces" && !path.startsWith("/omp/workspaces/")) return undefined;
	if (origin) return new Response("Forbidden", { status: 403 });
	const segments = path.split("/").filter(Boolean);
	try {
		if (segments.length === 2) {
			if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
			return Response.json({ workspaces: await workspace.list() });
		}
		if (segments.length === 3) {
			if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
			return Response.json(await workspace.get(decodeURIComponent(segments[2])));
		}
		if (segments.length !== 4) return new Response("Not found", { status: 404 });
		if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
		const name = decodeURIComponent(segments[2]);
		const body = await workspaceBody(req);
		switch (segments[3]) {
			case "sync": {
				return Response.json(
					await workspace.sync(name, body.state, {
						prune: body.prune === true,
						focus: body.focus !== false,
					}),
				);
			}
			case "open": {
				if (typeof body.url !== "string") throw new WorkspaceError("workspace open needs a url", 400);
				const openInput: { url: string; window?: string; active: boolean } = {
					url: body.url,
					active: body.active !== false,
				};
				if (typeof body.window === "string") openInput.window = body.window;
				const opened = await workspace.open(name, openInput);
				return Response.json({ ...opened.workspace, tabId: opened.tabId });
			}
			case "nav":
				if (typeof body.tab !== "string" || typeof body.url !== "string") {
					throw new WorkspaceError("workspace nav needs tab and url", 400);
				}
				return Response.json(await workspace.nav(name, { tab: body.tab, url: body.url }));
			case "focus": {
				const focusTarget: { tab?: string } = {};
				if (typeof body.tab === "string") focusTarget.tab = body.tab;
				return Response.json(await workspace.focus(name, focusTarget));
			}
			case "close": {
				const closeTarget: { tab?: string; all: boolean } = { all: body.all === true };
				if (typeof body.tab === "string") closeTarget.tab = body.tab;
				return Response.json(await workspace.close(name, closeTarget));
			}
			default:
				return new Response("Not found", { status: 404 });
		}
	} catch (error) {
		if (error instanceof WorkspaceError) {
			return Response.json({ error: error.message }, { status: error.status });
		}
		return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
	}
}

/** True when `raw` is a URL-parseable `ws://` authority without whitespace, slashes, userinfo, fragments or controls. */
function isWsAuthority(raw: string): boolean {
	if (/[\s/\\@#?]|[\x00-\x1f]/.test(raw)) return false;
	try {
		return new URL(`ws://${raw}`).host.length > 0;
	} catch {
		return false;
	}
}

/** Start the relay server on 127.0.0.1. Throws if the port is taken. */
export function startRelayServer(opts: RelayServerOptions): RelayServer {
	const log = opts.log ?? (() => {});
	const registry = { registryFile: opts.installRegistryFile };
	const bridge = new RelayBridge({
		log,
		group: opts.group === false ? null : typeof opts.group === "object" ? opts.group : DEFAULT_GROUP,
		async installedStamp(extensionId) {
			if (opts.chatOnly) return null;
			const installs = await readRelayInstalls(registry);
			const install = installs.find(row => !row.missing && extensionIdForPath(row.dir) === extensionId);
			return install ? installedRelayExtensionStamp(install.dir) : null;
		},
		async updateExtension(extensionId) {
			if (opts.chatOnly) return false;
			// Only a folder omp manages can be rewritten; Chrome named it by its path, so its id says which.
			if (!(await registeredRelayExtensionIds(registry)).includes(extensionId)) {
				log("connected extension is not a registered install; not updating it", { extensionId });
				return false;
			}
			const results = await syncRelayInstalls({ mode: "relay", ...registry });
			const failed = results.filter(result => result.status === "failed");
			for (const result of failed) log("extension install sync failed", result);
			return failed.length === 0 && results.some(result => "ompVersion" in result && result.ompVersion === VERSION);
		},
	});
	const workspace =
		opts.workspaceManager ??
		new WorkspaceManager({
			browser: bridge,
			...(opts.workspaceDir === undefined ? {} : { dir: opts.workspaceDir }),
		});
	const sockets = new Set<RelayWebSocket>();
	const instance = crypto.randomUUID();
	// Only macOS can hand the front app back; elsewhere the relay never reads it.
	if (process.platform === "darwin" && parseFlag(process.env.PI_BROWSER_RELAY_KEEP_FRONT, true)) {
		bridge.keepFrontAppWith(macOSFrontApp);
	}

	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: opts.port,
		async fetch(req, srv): Promise<Response | undefined> {
			const fallback = `127.0.0.1:${opts.port}`;
			const rawHost = req.headers.get("host")?.trim();
			const host = rawHost && isWsAuthority(rawHost) ? rawHost : fallback;
			const requestUrl =
				rawHost && rawHost !== host && req.url.startsWith(`http://${rawHost}`)
					? req.url.slice(`http://${rawHost}`.length)
					: req.url;
			const url = new URL(requestUrl, `http://${fallback}`);
			const path = url.pathname.replace(/\/+$/, "") || "/";
			const origin = req.headers.get("origin");
			if (path === "/cdp" || (path === "/ext" && !opts.chatOnly)) {
				const ext = path === "/ext";
				// Browsers set Origin on websocket upgrades; native CDP clients don't. `/cdp` rejects any Origin so a web
				// page can't drive the relay; `/ext` accepts only extensions.
				if (origin && (!ext || !origin.startsWith("chrome-extension://")))
					return new Response("Forbidden", { status: 403 });
				const data: SocketData = ext
					? { role: "ext", extensionId: origin?.match(EXTENSION_ORIGIN)?.[1] }
					: { role: "cdp", claim: url.searchParams.get("claim") ?? undefined };
				if (srv.upgrade(req, { data })) return undefined;
				return new Response("websocket upgrade required", { status: 426 });
			}
			if (path === RELAY_RECHECK_PATH || path === RELAY_RESTART_PATH) {
				if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
				// Like `/cdp`: browsers send Origin, the omp CLI does not; a web page must not trigger reloads or restarts.
				if (origin) return new Response("Forbidden", { status: 403 });
				if (path === RELAY_RECHECK_PATH) {
					bridge.recheckExtensions();
					return new Response(null, { status: 204 });
				}
				const restarting = opts.onRestart?.({
					version: url.searchParams.get("version") ?? "",
					idleOnly: url.searchParams.get("idle") === "1",
				});
				return new Response(null, { status: restarting ? 202 : 409 });
			}
			const workspaceResponse = await handleWorkspaceRequest(workspace, req, path, origin);
			if (workspaceResponse) return workspaceResponse;
			if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
			if (path === "/json/version") {
				if (bridge.ready)
					return Response.json({ ...bridge.versionInfo(`ws://${host}/cdp`), ompRelayInstance: instance });
				const unavailable = {
					ompRelayVersion: VERSION,
					ompRelayInstance: instance,
					error: "relay extension is not connected",
					ompRelayCdpClients: bridge.cdpClientCount,
				};
				return Response.json(unavailable, { status: 503 });
			}
			if (path === "/json" || path === "/json/list") return Response.json(bridge.listTargets());
			return new Response("Not found", { status: 404 });
		},
		websocket: {
			maxPayloadLength: MAX_PAYLOAD_BYTES,
			// Disabled: Bun caps idleTimeout at 255s, and the keepalive pings below detect dead peers via close.
			idleTimeout: 0,
			open(ws: RelayWebSocket): void {
				sockets.add(ws);
				if (ws.data.role === "ext") bridge.extConnected(ws, ws.data.extensionId);
				else ws.data.connId = bridge.cdpConnected(ws, ws.data.claim);
			},
			message(ws: RelayWebSocket, message: string | Buffer): void {
				const text = typeof message === "string" ? message : new TextDecoder().decode(message);
				if (ws.data.role === "ext") bridge.extMessage(ws, text);
				else if (ws.data.connId !== undefined) bridge.cdpMessage(ws.data.connId, text);
			},
			close(ws: RelayWebSocket): void {
				sockets.delete(ws);
				if (ws.data.role === "ext") bridge.extClosed(ws);
				else if (ws.data.connId !== undefined) bridge.cdpClosed(ws.data.connId);
			},
		},
	});

	// Puppeteer connections go silent while the agent is idle; protocol-level pings keep them under the idle timeout.
	const keepalive = setInterval(() => {
		for (const ws of sockets) ws.ping();
	}, WS_KEEPALIVE_MS);
	keepalive.unref();

	log("relay listening", { port: opts.port });
	return {
		bridge,
		workspace,
		port: server.port!,
		stop() {
			clearInterval(keepalive);
			server.stop(true);
		},
	};
}
