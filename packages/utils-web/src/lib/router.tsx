import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from "react";
import { useSyncExternalStore } from "react";

function currentPath(): string {
	const path = window.location.pathname.replace(/\/+$/, "");
	return path || "/";
}

function subscribe(callback: () => void): () => void {
	window.addEventListener("popstate", callback);
	return () => window.removeEventListener("popstate", callback);
}

export function usePath(): string {
	return useSyncExternalStore(subscribe, currentPath, () => "/");
}

export function navigate(to: string): void {
	if (to === currentPath() && !window.location.search) return;
	window.history.pushState(null, "", to);
	window.dispatchEvent(new PopStateEvent("popstate"));
}

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
	to: string;
	children: ReactNode;
}

export function Link({ to, children, onClick, ...rest }: LinkProps) {
	const handle = (event: MouseEvent<HTMLAnchorElement>) => {
		onClick?.(event);
		if (event.defaultPrevented) return;
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		navigate(to);
	};
	return (
		<a href={to} onClick={handle} {...rest}>
			{children}
		</a>
	);
}
