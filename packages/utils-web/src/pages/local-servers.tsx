import { AlertTriangle, RefreshCw, Server } from "lucide-react";
import { useEffect, useState } from "react";
import { LOCAL_SERVERS } from "../catalog";
import { Button, Panel } from "../components/ui";

interface PortEntry {
	address: string;
	port: number;
}

interface ServiceRow {
	name: string;
	kind: string;
	status: string;
	pid?: number;
	command?: string;
	cwd?: string;
	ports?: PortEntry[];
	addresses?: string[];
	url?: string;
	open?: boolean;
}

interface DashboardPayload {
	generated_at: string;
	services: ServiceRow[];
	errors?: string[];
	error?: string;
}

function shortenPath(value: string | undefined): string {
	if (!value) return "";
	return value.replace(/^\/Users\/[^/]+/, "~");
}

function addressLabel(address: string): string {
	if (address === "*" || address === "0.0.0.0" || address === "::") return "all interfaces";
	if (address === "127.0.0.1" || address === "::1") return "localhost";
	return address;
}

function timeLabel(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "";
	return date.toLocaleTimeString([], { hour12: false });
}

function ServiceCard({ service }: { service: ServiceRow }) {
	const ports = service.ports ?? [];
	const first = ports[0]?.port ?? "?";
	const extraPorts = ports.slice(1);
	const addresses = [...new Set((service.addresses ?? []).map(addressLabel))];
	const cwd = shortenPath(service.cwd);

	return (
		<div className="svc-card">
			<div className="svc-port">:{first}</div>
			<div className="svc-body" style={{ minWidth: 0 }}>
				<div className="svc-name" title={service.name}>
					{service.name}
				</div>
				{service.command && (
					<div className="svc-cmd" title={service.command}>
						{service.command}
					</div>
				)}
				<div className="svc-chips">
					<span className="chip">{service.kind}</span>
					<span className={`chip ${service.status === "running" ? "chip-accent" : ""}`}>{service.status}</span>
					{service.pid !== undefined && <span className="chip">pid {service.pid}</span>}
					{cwd && (
						<span className="chip" title={service.cwd}>
							{cwd}
						</span>
					)}
					{extraPorts.map(entry => (
						<span className="chip" key={`${entry.address}:${entry.port}`}>
							:{entry.port}
						</span>
					))}
					{addresses.map(address => (
						<span className="chip" key={address}>
							{address}
						</span>
					))}
				</div>
			</div>
			{service.open && service.url ? (
				<a className="svc-link" href={service.url} target="_blank" rel="noopener noreferrer">
					Open ↗
				</a>
			) : (
				<span className="svc-url" title={service.url}>
					{service.url}
				</span>
			)}
		</div>
	);
}

export function LocalServers() {
	const [data, setData] = useState<DashboardPayload | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [nonce, setNonce] = useState(0);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		let stopped = false;
		let controller: AbortController | null = null;
		setLoading(true);

		const load = async () => {
			controller?.abort();
			controller = new AbortController();
			try {
				const response = await fetch("/api/servers", { cache: "no-store", signal: controller.signal });
				const payload = (await response.json()) as DashboardPayload;
				if (!response.ok) throw new Error(payload.error ?? `dashboard responded with HTTP ${response.status}`);
				if (stopped) return;
				setData(payload);
				setError(null);
			} catch (cause) {
				if (stopped || (cause instanceof DOMException && cause.name === "AbortError")) return;
				setError(cause instanceof Error ? cause.message : String(cause));
			} finally {
				if (!stopped) setLoading(false);
			}
		};

		void load();
		const timer = setInterval(() => void load(), 3_000);
		return () => {
			stopped = true;
			clearInterval(timer);
			controller?.abort();
		};
	}, [nonce]);

	const services = data?.services ?? [];
	const warnings = data?.errors ?? [];

	return (
		<div className="tool-page">
			<header className="tool-head">
				<div className="tool-head-main">
					<h1 className="tool-title">{LOCAL_SERVERS.title}</h1>
					<p className="tool-desc">{LOCAL_SERVERS.description}</p>
				</div>
				<div className="tool-actions">
					<Button onClick={() => setNonce(value => value + 1)} disabled={loading}>
						<RefreshCw />
						Refresh
					</Button>
				</div>
			</header>

			<div className="panel">
				<div className="panel-head" style={{ textTransform: "none", letterSpacing: 0 }}>
					<span className="svc-summary">
						<span className="live-dot" />
						<span className="strong" style={{ color: "oklch(var(--accent))" }}>
							Live
						</span>
						<span>Updates every 3s</span>
						<span>·</span>
						<span>
							{services.length} service{services.length === 1 ? "" : "s"}
						</span>
						{data && (
							<>
								<span>·</span>
								<span>updated {timeLabel(data.generated_at)}</span>
							</>
						)}
					</span>
					<span className="faint mono tiny">ps + lsof</span>
				</div>
				<div className="panel-body">
					{error ? (
						<div className="warn-box" style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
							<AlertTriangle size={16} style={{ flex: "none", marginTop: 1 }} />
							<span>
								Could not reach the local dashboard proxy. The server at{" "}
								<span className="mono">127.0.0.1:18803</span> may be stopped.
								<br />
								<span className="faint">{error}</span>
							</span>
						</div>
					) : !data ? (
						<div className="hint">Loading services…</div>
					) : services.length === 0 ? (
						<div className="hint">No local services are listening right now.</div>
					) : (
						<div className="svc-grid">
							{services.map((service, index) => (
								<ServiceCard key={`${service.name}-${service.pid ?? index}-${index}`} service={service} />
							))}
						</div>
					)}
				</div>
			</div>

			{warnings.length > 0 && (
				<Panel title="Warnings">
					<ul style={{ margin: 0, paddingLeft: 18 }} className="small muted">
						{warnings.map(warning => (
							<li key={warning}>{warning}</li>
						))}
					</ul>
				</Panel>
			)}

			<div className="hint" style={{ display: "flex", alignItems: "center", gap: 6 }}>
				<Server size={13} />
				Discovered server-side with ps and lsof: omp services, their child listeners, the collab relay, and this
				site. The browser only talks to this app's own /api/servers endpoint.
			</div>
		</div>
	);
}
