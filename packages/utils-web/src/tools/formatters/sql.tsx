import { Eraser, Play, WrapText } from "lucide-react";
import { useState } from "react";
import { format as formatSql } from "sql-formatter";
import { Button, CodeArea, CopyButton, ErrorBox, Field, Segmented, Select } from "../../components/ui";
import { byteLength } from "../../lib/format";
import { useShareState } from "../../lib/share";
import type { ToolProps } from "../types";

type Dialect = "sql" | "mysql" | "postgresql" | "sqlite" | "bigquery";
type KeywordCase = "upper" | "lower" | "preserve";
type TabWidth = "2" | "4";

interface SqlState {
	input: string;
	dialect: Dialect;
	keywordCase: KeywordCase;
	tabWidth: TabWidth;
	wrap: boolean;
}

const INITIAL: SqlState = { input: "", dialect: "sql", keywordCase: "upper", tabWidth: "2", wrap: false };

const PLACEHOLDER = `select u.id,u.name,count(o.id) as orders from users u left join orders o on o.user_id=u.id where u.active=1 group by u.id,u.name order by orders desc limit 20;`;

function optionsFor(state: SqlState) {
	return {
		language: state.dialect,
		keywordCase: state.keywordCase,
		tabWidth: Number(state.tabWidth),
	};
}

export default function SqlFormatter({ id }: ToolProps) {
	const [state, setState] = useShareState<SqlState>(id, INITIAL);
	const [error, setError] = useState<string | null>(null);

	const runFormat = () => {
		try {
			const output = formatSql(state.input, optionsFor(state));
			setState({ ...state, input: output });
			setError(null);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : String(cause));
		}
	};

	return (
		<>
			<div className="tool-actions">
				<Button variant="primary" onClick={runFormat} disabled={!state.input.trim()}>
					<Play />
					Format
				</Button>
				<CopyButton value={state.input} />
				<Button variant="ghost" onClick={() => setState({ ...INITIAL, wrap: state.wrap })}>
					<Eraser />
					Clear
				</Button>
				<div className="spacer" />
				<Field label="Dialect">
					<Select
						value={state.dialect}
						onChange={dialect => setState({ ...state, dialect })}
						options={[
							{ value: "sql", label: "Standard SQL" },
							{ value: "mysql", label: "MySQL" },
							{ value: "postgresql", label: "PostgreSQL" },
							{ value: "sqlite", label: "SQLite" },
							{ value: "bigquery", label: "BigQuery" },
						]}
						aria-label="SQL dialect"
					/>
				</Field>
				<Field label="Keywords">
					<Segmented
						value={state.keywordCase}
						onChange={keywordCase => setState({ ...state, keywordCase })}
						options={[
							{ value: "upper", label: "UPPER" },
							{ value: "lower", label: "lower" },
							{ value: "preserve", label: "Keep" },
						]}
						label="Keyword case"
					/>
				</Field>
				<Field label="Tab width">
					<Segmented
						value={state.tabWidth}
						onChange={tabWidth => setState({ ...state, tabWidth })}
						options={[
							{ value: "2", label: "2" },
							{ value: "4", label: "4" },
						]}
						label="Tab width"
					/>
				</Field>
			</div>

			<div className="editor" style={{ minHeight: 460 }}>
				<div className="status-bar">
					<span>application/sql</span>
					<span style={{ display: "flex", alignItems: "center", gap: 12 }}>
						{state.input && <span>{byteLength(state.input)} bytes</span>}
						<button
							type="button"
							className="icon-btn"
							aria-pressed={state.wrap}
							title="Toggle word wrap"
							onClick={() => setState({ ...state, wrap: !state.wrap })}
						>
							<WrapText />
						</button>
					</span>
				</div>
				<CodeArea
					value={state.input}
					onChange={input => {
						setError(null);
						setState({ ...state, input });
					}}
					placeholder={PLACEHOLDER}
					minHeight={420}
					wrap={state.wrap}
					ariaLabel="SQL input"
				/>
			</div>

			{error && <ErrorBox>{error}</ErrorBox>}
		</>
	);
}
