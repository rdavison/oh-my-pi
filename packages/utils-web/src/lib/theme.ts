export type Theme = "light" | "dark" | "system";

const KEY = "utils-theme";

export function systemTheme(): "light" | "dark" {
	return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function getStoredTheme(): Theme {
	try {
		const value = localStorage.getItem(KEY);
		if (value === "light" || value === "dark" || value === "system") return value;
	} catch {
		// ignore
	}
	return "system";
}

export function applyTheme(theme: Theme): void {
	const resolved = theme === "system" ? systemTheme() : theme;
	document.documentElement.dataset.theme = resolved;
	document.documentElement.style.colorScheme = resolved;
}

export function storeTheme(theme: Theme): void {
	try {
		localStorage.setItem(KEY, theme);
	} catch {
		// ignore
	}
}

export function resolvedTheme(theme: Theme): "light" | "dark" {
	return theme === "system" ? systemTheme() : theme;
}
