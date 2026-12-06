import * as os from "node:os";

/**
 * Ported from rexweb's local services dashboard (`dashboard/server.ts`).
 * omp services are discovered from their `__omp_worker_shell_process` roots;
 * ports come from lsof, so child servers such as `bun run dev` are included.
 */

export interface PortEntry {
	address: string;
	port: number;
}

export type ServiceKind = "omp service" | "host service" | "external relay";

export interface ServiceRow {
	name: string;
	kind: ServiceKind;
	status: string;
	pid?: number;
	command: string;
	cwd: string;
	ports: PortEntry[];
	addresses: string[];
	url?: string;
	open: boolean;
}

export interface Dashboard {
	generated_at: string;
	services: ServiceRow[];
	errors: string[];
}

const CACHE_MS = 1_500;
const PS = "/bin/ps";
const LSOF = "/usr/sbin/lsof";
const HOME = os.homedir();

function message(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

async function run(argv: string[], timeoutMs = 10_000): Promise<string> {
	const proc = Bun.spawn(argv, { stdout: "pipe", stderr: "pipe" });
	let timedOut = false;
	const timer = setTimeout(() => {
		timedOut = true;
		proc.kill();
	}, timeoutMs);
	const [out, err, code] = await Promise.all([
		new Response(proc.stdout).text(),
		new Response(proc.stderr).text(),
		proc.exited,
	]);
	clearTimeout(timer);
	if (code !== 0 || timedOut) throw new Error((err || out).trim() || `${argv[0]} exited ${code}`);
	return out;
}

async function safeRun(argv: string[], timeoutMs = 10_000): Promise<string> {
	try {
		return await run(argv, timeoutMs);
	} catch {
		return "";
	}
}

interface ProcessInfo {
	pid: number;
	ppid: number;
	command: string;
}

function processTable(text: string): { processes: Map<number, ProcessInfo>; children: Map<number, number[]> } {
	const processes = new Map<number, ProcessInfo>();
	const children = new Map<number, number[]>();
	for (const line of text.split("\n")) {
		const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
		if (!match) continue;
		const pid = Number(match[1]);
		const ppid = Number(match[2]);
		const command = match[3] ?? "";
		processes.set(pid, { pid, ppid, command });
		const list = children.get(ppid) ?? [];
		list.push(pid);
		children.set(ppid, list);
	}
	return { processes, children };
}

function descendants(root: number, children: Map<number, number[]>): number[] {
	const seen = new Set<number>();
	const stack = [root];
	while (stack.length > 0) {
		const pid = stack.pop() as number;
		if (seen.has(pid)) continue;
		seen.add(pid);
		for (const child of children.get(pid) ?? []) stack.push(child);
	}
	return [...seen];
}

function parseListeners(text: string): PortEntry[] {
	const ports: PortEntry[] = [];
	for (const line of text.split("\n")) {
		if (!line.startsWith("n")) continue;
		const value = line.slice(1);
		const colon = value.lastIndexOf(":");
		if (colon < 0) continue;
		let address = value.slice(0, colon);
		if (address.startsWith("[") && address.endsWith("]")) address = address.slice(1, -1);
		const port = Number(value.slice(colon + 1));
		if (Number.isInteger(port) && port > 0) ports.push({ address, port });
	}
	return ports;
}

async function listenersFor(pid: number): Promise<PortEntry[]> {
	const out = await safeRun([LSOF, "-nP", "-a", "-p", String(pid), "-iTCP", "-sTCP:LISTEN", "-Fn"], 5_000);
	return parseListeners(out);
}

async function cwdFor(pid: number): Promise<string> {
	const out = await safeRun([LSOF, "-a", "-p", String(pid), "-d", "cwd", "-Fn"], 5_000);
	for (const line of out.split("\n")) {
		if (line.startsWith("n")) return line.slice(1);
	}
	return "";
}

function commandLabel(command: string): string {
	const marker = command.lastIndexOf(" -- ");
	return marker >= 0 ? command.slice(marker + 4) : command;
}

function serviceName(command: string): string | undefined {
	const match = /__omp_worker_shell_process\s+--source\s+\S*\/services\/[^/]+\/([^/]+)\/shell\.sh/.exec(command);
	return match?.[1];
}

function endpointFor(name: string, ports: PortEntry[]): { url?: string; open: boolean } {
	if (ports.length === 0) return { open: false };
	const port = ports[0]?.port;
	if (port === undefined) return { open: false };
	if (name.startsWith("collab-relay")) return { url: `ws://127.0.0.1:${port}`, open: false };
	if (name === "rexweb-dashboard") return { url: `http://127.0.0.1:${port}/`, open: true };
	if (name === "collab-session-registry") return { url: `http://127.0.0.1:${port}/sessions`, open: true };
	if (name === "utils-web") return { url: `http://127.0.0.1:${port}/local-servers`, open: true };
	return { url: `http://localhost:${port}`, open: true };
}

export interface DiscoveryConfig {
	host: string;
	port: number;
	name: string;
	command: string;
	cwd: string;
}

export async function loadDashboard(config: DiscoveryConfig): Promise<Dashboard> {
	const errors: string[] = [];
	const rows: ServiceRow[] = [];
	let processes = new Map<number, ProcessInfo>();
	let children = new Map<number, number[]>();

	const processText = await safeRun([PS, "-axo", "pid=,ppid=,command="], 10_000);
	if (processText) {
		const table = processTable(processText);
		processes = table.processes;
		children = table.children;
	} else {
		errors.push("Could not read the process table.");
	}

	// Roots: omp service launchers, the collab relay, and the former rexweb dashboard.
	const roots = new Map<string, { name: string; kind: ServiceKind; pids: Set<number>; commands: Set<string> }>();
	const addRoot = (key: string, name: string, kind: ServiceKind, pid: number, command: string): void => {
		const existing = roots.get(key) ?? { name, kind, pids: new Set<number>(), commands: new Set<string>() };
		existing.pids.add(pid);
		existing.commands.add(command);
		roots.set(key, existing);
	};
	for (const process of processes.values()) {
		const name = serviceName(process.command);
		if (name) {
			addRoot(name, name, "omp service", process.pid, process.command);
			continue;
		}
		if (process.command.includes("local-relay.ts")) {
			addRoot(
				`collab-relay:${process.pid}`,
				"collab-relay (external)",
				"external relay",
				process.pid,
				process.command,
			);
			continue;
		}
		if (process.command.includes("rexweb-dashboard")) {
			addRoot(
				`host:rexweb-dashboard:${process.pid}`,
				"rexweb-dashboard",
				"host service",
				process.pid,
				process.command,
			);
		}
	}

	await Promise.all(
		[...roots.values()].map(async root => {
			const pids = new Set<number>();
			for (const pid of root.pids) {
				for (const child of descendants(pid, children)) pids.add(child);
			}
			const ports = new Map<string, PortEntry>();
			let cwd = "";
			for (const pid of pids) {
				if (!cwd) cwd = await cwdFor(pid);
				for (const entry of await listenersFor(pid)) {
					ports.set(`${entry.address}:${entry.port}`, entry);
				}
			}
			if (ports.size === 0) return;
			const ordered = [...ports.values()].sort((a, b) => a.port - b.port || a.address.localeCompare(b.address));
			const addresses = [...new Set(ordered.map(entry => entry.address))];
			const command = [...root.commands][0] ?? "";
			const endpoint = endpointFor(root.name, ordered);
			rows.push({
				name: root.name,
				kind: root.kind,
				status: "running",
				pid: [...root.pids][0],
				command: commandLabel(command),
				cwd,
				ports: ordered,
				addresses,
				url: endpoint.url,
				open: endpoint.open,
			});
		}),
	);

	// This site is a host service, like the rexweb dashboard it replaces. When it
	// was started by omp the root scan already found it, so only add the row if
	// discovery missed it.
	if (!rows.some(row => row.name === config.name)) {
		rows.push({
			name: config.name,
			kind: "host service",
			status: "running",
			pid: process.pid,
			command: config.command,
			cwd: config.cwd,
			ports: [{ address: config.host, port: config.port }],
			addresses: [config.host],
			url: `http://localhost:${config.port}/local-servers`,
			open: true,
		});
	}

	rows.sort((a, b) => (a.ports[0]?.port ?? 0) - (b.ports[0]?.port ?? 0) || a.name.localeCompare(b.name));
	return { generated_at: new Date().toISOString(), services: rows, errors };
}

let cache: { at: number; data: Dashboard } | undefined;
let pending: Promise<Dashboard> | undefined;

export async function getDashboard(config: DiscoveryConfig): Promise<Dashboard> {
	if (cache && Date.now() - cache.at < CACHE_MS) return cache.data;
	if (!pending) {
		pending = loadDashboard(config)
			.then(data => {
				cache = { at: Date.now(), data };
				return data;
			})
			.finally(() => {
				pending = undefined;
			});
	}
	return pending;
}

export function describeError(error: unknown): string {
	return message(error);
}

export { HOME };
