import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { CATEGORIES, TOOL_BY_PATH } from "./catalog";
import { ConsoleDock } from "./components/console";
import { SearchPalette } from "./components/search";
import { MobileBar, Sidebar } from "./components/sidebar";
import { formatConsoleValue, pushConsole } from "./lib/console";
import { usePath } from "./lib/router";
import { applyTheme, getStoredTheme, resolvedTheme, storeTheme } from "./lib/theme";
import type { Theme } from "./lib/theme";
import { CategoryPage } from "./pages/category";
import { Home } from "./pages/home";
import { LocalServers } from "./pages/local-servers";
import { NotFound } from "./pages/not-found";
import { Settings } from "./pages/settings";
import { TOOL_COMPONENTS } from "./tools/registry";
import { ToolPage } from "./components/tool-page";

const TITLES = new Map<string, string>([
	["/", "Ahh Utils — Free online developer tools"],
	["/settings", "Settings — Ahh Utils"],
	["/local-servers", "Local servers — Ahh Utils"],
	...CATEGORIES.map(category => [category.path, `${category.title} — Ahh Utils`] as [string, string]),
]);

function titleFor(path: string): string {
	const tool = TOOL_BY_PATH.get(path);
	if (tool) return `${tool.title} — Ahh Utils`;
	return TITLES.get(path) ?? "Not found — Ahh Utils";
}

export function App() {
	const path = usePath();
	const [theme, setTheme] = useState<Theme>(getStoredTheme);
	const [searchOpen, setSearchOpen] = useState(false);
	const [mobileOpen, setMobileOpen] = useState(false);
	const scrollRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		applyTheme(theme);
		storeTheme(theme);
	}, [theme]);

	useEffect(() => {
		if (theme !== "system") return;
		const media = matchMedia("(prefers-color-scheme: dark)");
		const listener = () => applyTheme("system");
		media.addEventListener("change", listener);
		return () => media.removeEventListener("change", listener);
	}, [theme]);

	useEffect(() => {
		document.title = titleFor(path);
		scrollRef.current?.scrollTo({ top: 0 });
		setMobileOpen(false);
	}, [path]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
				event.preventDefault();
				setSearchOpen(open => !open);
				return;
			}
			if (event.key === "Escape") {
				setSearchOpen(false);
				setMobileOpen(false);
			}
		};
		const onError = (event: ErrorEvent) => pushConsole("error", event.message);
		const onRejection = (event: PromiseRejectionEvent) => pushConsole("error", formatConsoleValue(event.reason));
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("error", onError);
		window.addEventListener("unhandledrejection", onRejection);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("error", onError);
			window.removeEventListener("unhandledrejection", onRejection);
		};
	}, []);

	const onSearch = useCallback(() => setSearchOpen(true), []);

	const tool = TOOL_BY_PATH.get(path);
	const category = CATEGORIES.find(candidate => candidate.path === path);
	let page;
	if (path === "/") page = <Home onSearch={onSearch} />;
	else if (path === "/settings") page = <Settings theme={theme} onTheme={setTheme} />;
	else if (path === "/local-servers") page = <LocalServers />;
	else if (tool) {
		const Component = TOOL_COMPONENTS[tool.id];
		page = Component ? (
			<ToolPage tool={tool}>
				<Suspense fallback={<div className="hint">Loading tool…</div>}>
					<Component id={tool.id} />
				</Suspense>
			</ToolPage>
		) : (
			<NotFound />
		);
	} else if (category) page = <CategoryPage category={category} />;
	else page = <NotFound />;

	return (
		<div className="app">
			<Sidebar
				path={path}
				theme={theme}
				onToggleTheme={() => setTheme(resolvedTheme(theme) === "dark" ? "light" : "dark")}
				mobileOpen={mobileOpen}
				onCloseMobile={() => setMobileOpen(false)}
				onSearch={onSearch}
			/>
			{mobileOpen && <div className="mobile-scrim" onClick={() => setMobileOpen(false)} />}
			<div className="main">
				<MobileBar onMenu={() => setMobileOpen(true)} onSearch={onSearch} />
				<div className="main-scroll" ref={scrollRef}>
					{page}
				</div>
				<ConsoleDock />
			</div>
			{searchOpen && <SearchPalette onClose={() => setSearchOpen(false)} />}
		</div>
	);
}
