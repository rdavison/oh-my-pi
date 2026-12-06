import { Trash2 } from "lucide-react";
import type { Theme } from "../lib/theme";
import { Button, Segmented } from "../components/ui";

const THEME_OPTIONS: { value: Theme; label: string }[] = [
	{ value: "system", label: "System" },
	{ value: "light", label: "Light" },
	{ value: "dark", label: "Dark" },
];

export function Settings({ theme, onTheme }: { theme: Theme; onTheme: (theme: Theme) => void }) {
	return (
		<div className="settings-page">
			<header>
				<h1 className="page-title" style={{ marginTop: 0 }}>
					Settings
				</h1>
				<p className="page-lede">Preferences are stored in this browser only.</p>
			</header>

			<div className="settings-card">
				<div>
					<h3>Theme</h3>
					<p>Follow the system or pin a light or dark palette.</p>
				</div>
				<Segmented value={theme} onChange={onTheme} options={THEME_OPTIONS} label="Theme" />
			</div>

			<div className="settings-card">
				<div>
					<h3>Clear all local data</h3>
					<p>Delete saved tool state, history, and preferences. Every tool resets to its default.</p>
				</div>
				<Button
					onClick={() => {
						if (!window.confirm("Clear all saved tool state and preferences in this browser?")) return;
						try {
							localStorage.clear();
							sessionStorage.clear();
						} catch {
							// ignore
						}
						window.location.hash = "";
						window.location.reload();
					}}
				>
					<Trash2 />
					Clear all data
				</Button>
			</div>
		</div>
	);
}
