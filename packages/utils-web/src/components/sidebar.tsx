import { ChevronRight, Menu, Moon, Search, Settings, Sun } from "lucide-react";
import { useState } from "react";
import { CATEGORIES, LOCAL_SERVERS, toolsInCategory } from "../catalog";
import { Link } from "../lib/router";
import type { Theme } from "../lib/theme";
import { resolvedTheme } from "../lib/theme";

function isActive(path: string, current: string): boolean {
	return path === current;
}

export function Sidebar({
	path,
	theme,
	onToggleTheme,
	mobileOpen,
	onCloseMobile,
	onSearch,
}: {
	path: string;
	theme: Theme;
	onToggleTheme: () => void;
	mobileOpen: boolean;
	onCloseMobile: () => void;
	onSearch: () => void;
}) {
	const [closed, setClosed] = useState<Set<string>>(new Set());
	const dark = resolvedTheme(theme) === "dark";

	const toggleGroup = (id: string) => {
		setClosed(previous => {
			const next = new Set(previous);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	};

	return (
		<aside className="sidebar" data-mobile-open={mobileOpen}>
			<Link to="/" className="sidebar-brand" onClick={onCloseMobile}>
				<span className="brand-mark">Au</span>
				<span className="brand-name">Ahh Utils</span>
			</Link>

			<div className="sidebar-search">
				<button type="button" className="search-trigger" onClick={onSearch}>
					<Search />
					Search tools
					<kbd className="kbd">⌘K</kbd>
				</button>
			</div>

			<nav className="nav" aria-label="Tools">
				{CATEGORIES.map(category => {
					const items = toolsInCategory(category.id);
					const open = !closed.has(category.id);
					return (
						<div className="nav-group" key={category.id}>
							<button
								type="button"
								className="nav-group-label"
								data-open={open}
								aria-expanded={open}
								onClick={() => toggleGroup(category.id)}
							>
								<ChevronRight />
								{category.label}
							</button>
							{open && (
								<ul className="nav-list">
									{items.map(tool => {
										const Icon = tool.icon;
										return (
											<li key={tool.id}>
												<Link
													to={tool.path}
													className="nav-link"
													data-active={isActive(tool.path, path)}
													onClick={onCloseMobile}
												>
													<Icon />
													{tool.title}
												</Link>
											</li>
										);
									})}
								</ul>
							)}
						</div>
					);
				})}
				<div className="nav-group">
					<div className="nav-group-label" data-open="true">
						<ChevronRight />
						Local
					</div>
					<ul className="nav-list">
						<li>
							<Link
								to={LOCAL_SERVERS.path}
								className="nav-link"
								data-active={isActive(LOCAL_SERVERS.path, path)}
								onClick={onCloseMobile}
							>
								<LOCAL_SERVERS.icon />
								{LOCAL_SERVERS.title}
							</Link>
						</li>
					</ul>
				</div>
			</nav>

			<div className="sidebar-foot">
				<Link to="/settings" className="nav-link" data-active={isActive("/settings", path)} onClick={onCloseMobile}>
					<Settings />
					Settings
				</Link>
				<button
					type="button"
					className="theme-toggle"
					onClick={onToggleTheme}
					title={dark ? "Switch to light theme" : "Switch to dark theme"}
					aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
				>
					{dark ? <Sun /> : <Moon />}
				</button>
			</div>
		</aside>
	);
}

export function MobileBar({ onMenu, onSearch }: { onMenu: () => void; onSearch: () => void }) {
	return (
		<div className="mobile-bar">
			<button type="button" className="icon-btn" aria-label="Open navigation" onClick={onMenu}>
				<Menu />
			</button>
			<Link to="/" className="brand">
				<span className="brand-mark">Au</span>
				Ahh Utils
			</Link>
			<div className="spacer" />
			<button type="button" className="icon-btn" aria-label="Search tools" onClick={onSearch}>
				<Search />
			</button>
		</div>
	);
}
