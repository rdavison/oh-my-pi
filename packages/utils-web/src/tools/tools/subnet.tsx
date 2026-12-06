import { useMemo } from "react";
import { CopyButton, ErrorBox, Field, Hint, ResultCard } from "../../components/ui";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

interface SubnetState {
	cidr: string;
}

const INITIAL: SubnetState = { cidr: "192.168.1.10/24" };

const EXAMPLES = ["192.168.1.10/24", "10.0.0.0/8", "203.0.113.5/31", "198.51.100.7/32", "172.16.4.20/30"];

interface ParsedCidr {
	address: number;
	prefix: number;
	addressText: string;
}

interface SubnetResult {
	addressText: string;
	cidr: string;
	network: string;
	broadcast: string;
	netmask: string;
	wildcard: string;
	firstHost: string;
	lastHost: string;
	total: string;
	usable: string;
	note: string | null;
}

function parseCidr(raw: string): ParsedCidr {
	const trimmed = raw.trim();
	if (!trimmed) {
		throw new Error("Enter an IPv4 address in CIDR form, for example 192.168.1.10/24.");
	}
	const pieces = trimmed.split("/");
	if (pieces.length !== 2) {
		throw new Error('Use CIDR notation: an IPv4 address, a "/", and a prefix length from 0 to 32.');
	}
	const [addressText, prefixText] = pieces;

	const octets = addressText.split(".");
	if (octets.length !== 4) {
		throw new Error(`Invalid IPv4 address "${addressText}": expected four octets separated by dots.`);
	}
	let address = 0;
	for (let index = 0; index < octets.length; index += 1) {
		const octet = octets[index];
		if (!/^\d{1,3}$/.test(octet)) {
			throw new Error(`Invalid IPv4 address "${addressText}": octet ${index + 1} is not a number.`);
		}
		const value = Number(octet);
		if (value > 255) {
			throw new Error(`Invalid IPv4 address "${addressText}": octet ${index + 1} (${value}) is out of range 0-255.`);
		}
		address = address * 256 + value;
	}

	if (!/^\d{1,2}$/.test(prefixText)) {
		throw new Error(`Invalid prefix length "${prefixText}": use a whole number from 0 to 32.`);
	}
	const prefix = Number(prefixText);
	if (prefix < 0 || prefix > 32) {
		throw new Error(`Prefix length ${prefix} is out of range 0-32.`);
	}

	return {
		address,
		prefix,
		addressText: octets.map(octet => String(Number(octet))).join("."),
	};
}

function intToIp(value: number): string {
	return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join(".");
}

function calculate(parsed: ParsedCidr): SubnetResult {
	const mask = parsed.prefix === 0 ? 0 : (0xffffffff << (32 - parsed.prefix)) >>> 0;
	const network = (parsed.address & mask) >>> 0;
	const broadcast = (network | (~mask >>> 0)) >>> 0;
	const wildcard = ~mask >>> 0;
	const total = 2 ** (32 - parsed.prefix);

	let firstHost = network;
	let lastHost = broadcast;
	let usable = 0;
	let note: string | null = null;

	if (parsed.prefix === 32) {
		usable = 1;
		note = "Single host (/32): the address is both the network and the host address.";
	} else if (parsed.prefix === 31) {
		usable = 2;
		note = "Point-to-point link (/31): both addresses are usable under RFC 3021.";
	} else {
		firstHost = network + 1;
		lastHost = broadcast - 1;
		usable = total - 2;
		note = null;
	}

	return {
		addressText: parsed.addressText,
		cidr: `${parsed.addressText}/${parsed.prefix}`,
		network: intToIp(network),
		broadcast: intToIp(broadcast),
		netmask: intToIp(mask),
		wildcard: intToIp(wildcard),
		firstHost: intToIp(firstHost),
		lastHost: intToIp(lastHost),
		total: total.toLocaleString("en-US"),
		usable: usable.toLocaleString("en-US"),
		note,
	};
}

export default function SubnetCalculator({ id }: ToolProps) {
	const [state, setState] = useShareState<SubnetState>(id, INITIAL);

	const parsed = useMemo(() => {
		try {
			return { result: calculate(parseCidr(state.cidr)), error: null };
		} catch (cause) {
			return { result: null, error: cause instanceof Error ? cause.message : String(cause) };
		}
	}, [state.cidr]);

	const summary = parsed.result
		? [
				`CIDR: ${parsed.result.cidr}`,
				`Network: ${parsed.result.network}`,
				`Broadcast: ${parsed.result.broadcast}`,
				`Netmask: ${parsed.result.netmask}`,
				`Wildcard: ${parsed.result.wildcard}`,
				`First usable: ${parsed.result.firstHost}`,
				`Last usable: ${parsed.result.lastHost}`,
				`Total addresses: ${parsed.result.total}`,
				`Usable hosts: ${parsed.result.usable}`,
			].join("\n")
		: "";

	return (
		<>
			<div className="tool-actions">
				<CopyButton value={summary} label="Copy summary" disabled={!parsed.result} />
				<div className="spacer" />
				{parsed.result && <span className="chip chip-accent">Valid CIDR</span>}
				{parsed.error && <span className="chip chip-err">Invalid CIDR</span>}
			</div>

			<Field label="IPv4 CIDR" hint="An IPv4 address followed by a prefix length, such as 192.168.1.10/24.">
				<input
					className="input mono"
					value={state.cidr}
					onChange={event => setState({ cidr: event.target.value })}
					placeholder="192.168.1.10/24"
					spellCheck={false}
					aria-label="IPv4 CIDR address"
				/>
			</Field>

			<div className="row">
				<span className="tiny faint">Examples</span>
				{EXAMPLES.map(example => (
					<button
						key={example}
						type="button"
						className="chip mono"
						style={{ background: "transparent", borderRadius: 0 }}
						onClick={() => setState({ cidr: example })}
					>
						{example}
					</button>
				))}
			</div>

			{parsed.error && state.cidr.trim() !== "" && <ErrorBox>{parsed.error}</ErrorBox>}
			{!state.cidr.trim() && <Hint>Enter a CIDR block to calculate its network details.</Hint>}

			{parsed.result && (
				<>
					<div className="result-grid">
						<ResultCard label="Address" value={parsed.result.addressText} />
						<ResultCard label="Network" value={parsed.result.network} />
						<ResultCard label="Broadcast" value={parsed.result.broadcast} />
						<ResultCard label="Netmask" value={parsed.result.netmask} />
						<ResultCard label="Wildcard mask" value={parsed.result.wildcard} />
						<ResultCard label="First usable host" value={parsed.result.firstHost} />
						<ResultCard label="Last usable host" value={parsed.result.lastHost} />
						<ResultCard label="Total addresses" value={parsed.result.total} />
						<ResultCard label="Usable hosts" value={parsed.result.usable} />
					</div>
					{parsed.result.note && <Hint>{parsed.result.note}</Hint>}
				</>
			)}
		</>
	);
}
