import type { CategoryMeta } from "../catalog";
import { toolsInCategory } from "../catalog";
import { Link } from "../lib/router";

export function CategoryPage({ category }: { category: CategoryMeta }) {
	const items = toolsInCategory(category.id);
	return (
		<div className="category-page">
			<header className="category-head">
				<p className="eyebrow">{category.label}</p>
				<h1 className="page-title">{category.title}</h1>
				<p className="page-lede">{category.blurb}</p>
			</header>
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
		</div>
	);
}
