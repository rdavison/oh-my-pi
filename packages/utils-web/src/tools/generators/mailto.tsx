import { Eraser, ExternalLink } from "lucide-react";
import { Button, CopyButton, ErrorBox, Field, Hint, Panel } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface MailtoState {
	to: string;
	cc: string;
	bcc: string;
	subject: string;
	body: string;
}

const INITIAL: MailtoState = { to: "", cc: "", bcc: "", subject: "", body: "" };
const EMAIL_PATTERN = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

function splitList(value: string): string[] {
	return value
		.split(",")
		.map(item => item.trim())
		.filter(Boolean);
}

function buildLink(state: MailtoState): string {
	const to = splitList(state.to);
	const cc = splitList(state.cc);
	const bcc = splitList(state.bcc);
	const params: string[] = [];
	if (cc.length) params.push(`cc=${cc.map(encodeURIComponent).join(",")}`);
	if (bcc.length) params.push(`bcc=${bcc.map(encodeURIComponent).join(",")}`);
	if (state.subject.trim()) params.push(`subject=${encodeURIComponent(state.subject)}`);
	if (state.body.trim()) params.push(`body=${encodeURIComponent(state.body)}`);
	const recipients = to.map(encodeURIComponent).join(",");
	return `mailto:${recipients}${params.length ? `?${params.join("&")}` : ""}`;
}

export default function MailtoGenerator({ id }: ToolProps) {
	const [state, setState] = useShareState<MailtoState>(id, INITIAL);

	const link = buildLink(state);
	const recipients = [...splitList(state.to), ...splitList(state.cc), ...splitList(state.bcc)];
	const invalid = recipients.filter(email => !EMAIL_PATTERN.test(email));
	const hasContent = recipients.length > 0 || state.subject.trim().length > 0 || state.body.trim().length > 0;
	const blocked = !hasContent || invalid.length > 0;

	return (
		<>
			<div className="tool-actions">
				<CopyButton value={link} label="Copy link" disabled={blocked} />
				<Button
					variant="primary"
					onClick={() => {
						window.location.href = link;
					}}
					disabled={blocked}
				>
					<ExternalLink />
					Open in mail app
				</Button>
				<Button variant="ghost" onClick={() => setState({ ...INITIAL })} disabled={!hasContent}>
					<Eraser />
					Clear
				</Button>
			</div>

			<Field label="To" hint="Comma-separated email addresses">
				<input
					className="input"
					type="text"
					value={state.to}
					onChange={event => setState(current => ({ ...current, to: event.target.value }))}
					placeholder="you@example.com, team@example.com"
					spellCheck={false}
				/>
			</Field>

			<div className="grid-2">
				<Field label="CC" hint="Comma-separated">
					<input
						className="input"
						type="text"
						value={state.cc}
						onChange={event => setState(current => ({ ...current, cc: event.target.value }))}
						placeholder="cc@example.com"
						spellCheck={false}
					/>
				</Field>
				<Field label="BCC" hint="Comma-separated">
					<input
						className="input"
						type="text"
						value={state.bcc}
						onChange={event => setState(current => ({ ...current, bcc: event.target.value }))}
						placeholder="bcc@example.com"
						spellCheck={false}
					/>
				</Field>
			</div>

			<Field label="Subject">
				<input
					className="input"
					type="text"
					value={state.subject}
					onChange={event => setState(current => ({ ...current, subject: event.target.value }))}
					placeholder="Subject line"
				/>
			</Field>

			<Field label="Body" hint="Plain text; line breaks are preserved in the link.">
				<textarea
					className="textarea"
					rows={7}
					value={state.body}
					onChange={event => setState(current => ({ ...current, body: event.target.value }))}
					placeholder="Write your message…"
					style={{ minHeight: 150 }}
				/>
			</Field>

			{invalid.length > 0 && (
				<ErrorBox>
					Invalid email address{invalid.length === 1 ? "" : "es"}: {invalid.join(", ")}
				</ErrorBox>
			)}

			{recipients.length === 0 && <Hint>No recipients yet — the generated link opens a blank compose window.</Hint>}

			<Panel title="mailto link">
				<div className="mono break small">{link}</div>
			</Panel>
		</>
	);
}
