import { ArrowRight } from "lucide-react";
import { CATEGORIES, LOCAL_SERVERS, TOOLS, toolsInCategory } from "../catalog";
import { Link } from "../lib/router";
import { Kbd } from "../components/ui";

export function Home({ onSearch }: { onSearch: () => void }) {
	return (
		<div className="home">
			<header className="hero">
				<h1>Ahh Utils</h1>
				<p className="hero-lede">
					{TOOLS.length} tools for formatting, converting, and generating code. They run in your browser, and you
					can share any result as a link.
				</p>
				<div className="hero-actions">
					<Link to="/utilities/formatters/json" className="btn btn-primary btn-lg">
						Open JSON Formatter
						<ArrowRight />
					</Link>
					<button type="button" className="hero-or" onClick={onSearch}>
						or press <Kbd>⌘K</Kbd> to search
					</button>
				</div>
			</header>

			<Link to={LOCAL_SERVERS.path} className="callout">
				<span className="callout-icon">
					<LOCAL_SERVERS.icon />
				</span>
				<span className="grow">
					<span className="callout-title">{LOCAL_SERVERS.title}</span>
					<span className="callout-desc">
						Live view of the omp services and relays on this machine, discovered from ps and lsof.
					</span>
				</span>
				<span className="callout-arrow">Open dashboard →</span>
			</Link>

			{CATEGORIES.map(category => {
				const items = toolsInCategory(category.id);
				return (
					<section className="section" key={category.id}>
						<div className="section-head">
							<h2>{category.label}</h2>
							<span className="section-count">{items.length} tools</span>
						</div>
						<div className="card-grid">
							{items.map(tool => {
								const Icon = tool.icon;
								return (
									<Link key={tool.id} to={tool.path} className="tool-card">
										<span className="card-title">
											<Icon />
											{tool.title}
										</span>
										<span className="card-desc">{tool.description}</span>
									</Link>
								);
							})}
						</div>
					</section>
				);
			})}
		</div>
	);
}
