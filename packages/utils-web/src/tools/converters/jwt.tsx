import { Eraser } from "lucide-react";
import { useMemo } from "react";
import { Button, CodeArea, CopyButton, ErrorBox, Hint, OkBox, Panel, WarnBox } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface JwtState {
	token: string;
}

const INITIAL: JwtState = { token: "" };

const SAMPLE_TOKEN =
	"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

interface Decoded {
	header: Record<string, unknown>;
	payload: Record<string, unknown>;
	signature: string;
}

type Outcome = { ok: true; value: Decoded } | { ok: false; error: string | null };

function decodeSegment(segment: string, label: string): string {
	const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
	if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)) throw new Error(`${label} is not valid base64url.`);
	const body = normalized.replace(/=+$/, "");
	if (body.length % 4 === 1) throw new Error(`${label} has an invalid base64url length.`);
	const padded = body + "=".repeat((4 - (body.length % 4)) % 4);
	let binary: string;
	try {
		binary = atob(padded);
	} catch {
		throw new Error(`${label} is not valid base64url.`);
	}
	const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
	try {
		return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	} catch {
		throw new Error(`${label} does not contain valid UTF-8.`);
	}
}

function decodeToken(token: string): Outcome {
	if (!token) return { ok: false, error: null };
	const parts = token.split(".");
	if (parts.length !== 3) {
		return { ok: false, error: `A JWT must have three dot-separated parts; this token has ${parts.length}.` };
	}
	try {
		const headerText = decodeSegment(parts[0], "Header");
		const payloadText = decodeSegment(parts[1], "Payload");
		let header: unknown;
		let payload: unknown;
		try {
			header = JSON.parse(headerText);
		} catch (cause) {
			throw new Error(`Header is not valid JSON: ${cause instanceof Error ? cause.message : String(cause)}`);
		}
		try {
			payload = JSON.parse(payloadText);
		} catch (cause) {
			throw new Error(`Payload is not valid JSON: ${cause instanceof Error ? cause.message : String(cause)}`);
		}
		if (!header || typeof header !== "object" || Array.isArray(header)) {
			throw new Error("Header must be a JSON object.");
		}
		if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
			throw new Error("Payload must be a JSON object.");
		}
		return {
			ok: true,
			value: {
				header: header as Record<string, unknown>,
				payload: payload as Record<string, unknown>,
				signature: parts[2],
			},
		};
	} catch (cause) {
		return { ok: false, error: cause instanceof Error ? cause.message : String(cause) };
	}
}

function formatClaimValue(value: unknown): string {
	if (typeof value === "string") return value;
	return JSON.stringify(value) ?? String(value);
}

function formatClaimDate(ms: number): string {
	return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" });
}

interface ClaimRow {
	name: string;
	raw: unknown;
	ms: number | null;
	status: { label: string; ok: boolean };
}

function buildClaims(payload: Record<string, unknown>, now: number): ClaimRow[] {
	const rows: ClaimRow[] = [];
	for (const name of ["exp", "iat", "nbf"]) {
		if (!(name in payload)) continue;
		const raw = payload[name];
		const numeric = typeof raw === "number" && Number.isFinite(raw) ? raw : null;
		const ms = numeric === null ? null : numeric * 1_000;
		if (ms === null) {
			rows.push({ name, raw, ms, status: { label: "Not numeric", ok: false } });
			continue;
		}
		if (name === "exp") {
			rows.push({
				name,
				raw,
				ms,
				status: ms <= now ? { label: "Expired", ok: false } : { label: "Valid", ok: true },
			});
		} else if (name === "nbf") {
			rows.push({
				name,
				raw,
				ms,
				status: ms > now ? { label: "Not yet valid", ok: false } : { label: "Valid", ok: true },
			});
		} else {
			rows.push({
				name,
				raw,
				ms,
				status: ms > now ? { label: "In the future", ok: false } : { label: "Valid", ok: true },
			});
		}
	}
	return rows;
}

export default function JwtDecoder({ id }: ToolProps) {
	const [state, setState] = useShareState<JwtState>(id, INITIAL);
	const outcome = useMemo(() => decodeToken(state.token.trim()), [state.token]);
	const now = Date.now();

	const payloadJson = outcome.ok ? JSON.stringify(outcome.value.payload, null, 2) : "";
	const headerJson = outcome.ok ? JSON.stringify(outcome.value.header, null, 2) : "";
	const claims = outcome.ok ? buildClaims(outcome.value.payload, now) : [];
	const expiry =
		outcome.ok && typeof outcome.value.payload.exp === "number" ? outcome.value.payload.exp * 1_000 : null;

	return (
		<>
			<div className="tool-actions">
				<Button onClick={() => setState({ token: SAMPLE_TOKEN })}>Sample token</Button>
				<CopyButton value={payloadJson} label="Copy payload" />
				<Button variant="ghost" onClick={() => setState({ token: "" })}>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				{outcome.ok && (
					<span className="status-ok">
						<span className="dot" />
						Decoded
					</span>
				)}
				{!outcome.ok && outcome.error && <span className="status-err">Invalid</span>}
			</div>

			<div className="editor">
				<div className="status-bar">
					<span>JWT</span>
					<span>{state.token.trim().split(".").length - 1} dots</span>
				</div>
				<CodeArea
					value={state.token}
					onChange={token => setState({ token })}
					placeholder="Paste a JWT (header.payload.signature)…"
					minHeight={130}
					wrap
					ariaLabel="JWT token"
				/>
			</div>

			{!outcome.ok && outcome.error && <ErrorBox>{outcome.error}</ErrorBox>}

			{outcome.ok && (
				<>
					{expiry !== null &&
						(expiry <= now ? (
							<WarnBox>This token expired {formatClaimDate(expiry)}.</WarnBox>
						) : (
							<OkBox>This token is not expired. It expires {formatClaimDate(expiry)}.</OkBox>
						))}

					<div className="split">
						<Panel title="Header" flush>
							<CodeArea
								value={headerJson}
								onChange={() => undefined}
								readOnly
								minHeight={180}
								ariaLabel="Decoded JWT header"
							/>
						</Panel>
						<Panel title="Payload" flush>
							<CodeArea
								value={payloadJson}
								onChange={() => undefined}
								readOnly
								minHeight={180}
								ariaLabel="Decoded JWT payload"
							/>
						</Panel>
					</div>

					<Panel title="Time claims" flush>
						{claims.length === 0 ? (
							<div className="panel-body">
								<p className="hint">This payload has no exp, iat, or nbf claims.</p>
							</div>
						) : (
							<table className="table">
								<thead>
									<tr>
										<th>Claim</th>
										<th>Value</th>
										<th>Local time</th>
										<th>Status</th>
									</tr>
								</thead>
								<tbody>
									{claims.map(claim => (
										<tr key={claim.name}>
											<td className="mono">{claim.name}</td>
											<td className="mono">{formatClaimValue(claim.raw)}</td>
											<td>{claim.ms === null ? "—" : formatClaimDate(claim.ms)}</td>
											<td>
												<span className={claim.status.ok ? "chip chip-accent" : "chip chip-err"}>
													{claim.status.label}
												</span>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						)}
					</Panel>

					<Panel
						title="Signature"
						right={<CopyButton value={outcome.value.signature} label="Copy signature" size="sm" />}
					>
						<div className="output mono break" style={{ minHeight: 0 }}>
							{outcome.value.signature || <span className="faint">(empty — unsigned token)</span>}
						</div>
						<Hint>This tool decodes the token only; the signature is shown but not verified.</Hint>
					</Panel>
				</>
			)}

			{!outcome.ok && !outcome.error && (
				<Hint>
					Paste a JWT to decode its header and payload. The token stays in your browser; use “Sample token” to try
					one.
				</Hint>
			)}
		</>
	);
}
