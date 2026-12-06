import type { ReactNode } from "react";
import { categoryOf, toolsInCategory } from "../catalog";
import type { ToolMeta } from "../catalog";
import { Link } from "../lib/router";
import { ShareLinkButton } from "./ui";

export function ToolPage({ tool, children }: { tool: ToolMeta; children: ReactNode }) {
	const category = categoryOf(tool);
	const related = toolsInCategory(tool.category)
		.filter(candidate => candidate.id !== tool.id)
		.slice(0, 4);

	return (
		<div className="tool-page">
			<header className="tool-head">
				<div className="tool-head-main">
					<h1 className="tool-title">{tool.title}</h1>
					<p className="tool-desc">{tool.description}</p>
				</div>
				<ShareLinkButton />
			</header>

			{children}

			{related.length > 0 && (
				<section className="related" aria-labelledby="related-tools">
					<div className="related-head">
						<h2 id="related-tools">More {category.label.toLowerCase()}</h2>
						<Link to={category.path}>View all</Link>
					</div>
					<div className="card-grid">
						{related.map(item => {
							const Icon = item.icon;
							return (
								<Link key={item.id} to={item.path} className="tool-card">
									<span className="card-title">
										<Icon />
										{item.title}
									</span>
									<span className="card-desc">{item.description}</span>
								</Link>
							);
						})}
					</div>
				</section>
			)}
		</div>
	);
}
