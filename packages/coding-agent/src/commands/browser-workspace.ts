/**
 * `omp browser-workspace` — named browser-native workspaces rendered by real Chrome.
 */
import { Args, CliUsageError, Command, Flags } from "@oh-my-pi/pi-utils/cli";
import { BROWSER_WORKSPACE_ACTIONS, runBrowserWorkspaceCommand } from "../cli/browser-workspace-cli";
import { browserWorkspaceHelp } from "../cli/command-help";
import { WorkspaceError } from "../tools/browser/relay/workspaces";

export default class BrowserWorkspace extends Command {
	static description = browserWorkspaceHelp.description;

	static args = {
		action: Args.string({
			description: `Action: ${BROWSER_WORKSPACE_ACTIONS.join(" | ")}`,
			options: [...BROWSER_WORKSPACE_ACTIONS],
			required: true,
		}),
		name: Args.string({ description: "Workspace name (not needed for list)", required: false }),
		value: Args.string({ description: "URL for open or nav", required: false }),
	};

	static flags = {
		tab: Flags.string({ description: "Workspace tab id for nav, focus, or close" }),
		window: Flags.string({ description: "Workspace window id for open (default: the active window)" }),
		file: Flags.string({ description: "JSON desired-state file for sync (default: the stored workspace file)" }),
		prune: Flags.boolean({
			description: "sync: close workspace-group tabs the desired state no longer names",
			default: false,
		}),
		all: Flags.boolean({ description: "close: remove every tab of the workspace", default: false }),
		relay: Flags.string({ description: "Relay base URL (default: the newest live local relay)" }),
		json: Flags.boolean({ char: "j", description: "Emit machine-readable JSON", default: false }),
	};

	static examples = [
		"omp browser-workspace list",
		"omp browser-workspace get frontend",
		"omp browser-workspace open frontend http://localhost:3000",
		"omp browser-workspace nav frontend http://localhost:3000 --tab t-1a2b3c4d",
		"omp browser-workspace sync frontend --file workspace.json --prune",
		"omp browser-workspace focus frontend",
		"omp browser-workspace close frontend --all",
	];

	async run(): Promise<void> {
		const { args, argv, flags } = await this.parse(BrowserWorkspace);
		const action = BROWSER_WORKSPACE_ACTIONS.find(candidate => candidate === args.action);
		if (action === undefined) throw new CliUsageError(`Unknown action: ${args.action}`);
		if (action === "list" && (args.name !== undefined || args.value !== undefined || argv.length > 1)) {
			throw new CliUsageError(
				"browser-workspace list takes no workspace name (usage: browser-workspace list [--json])",
			);
		}
		if (action !== "list" && args.name === undefined) {
			throw new CliUsageError(`browser-workspace ${action} needs a workspace name`);
		}
		if (action === "open" && args.value === undefined) {
			throw new CliUsageError("browser-workspace open needs a URL");
		}
		if (action === "nav" && (args.value === undefined || flags.tab === undefined)) {
			throw new CliUsageError("browser-workspace nav needs a URL and --tab");
		}
		try {
			await runBrowserWorkspaceCommand({
				action,
				name: args.name,
				url: action === "open" || action === "nav" ? args.value : undefined,
				tab: flags.tab,
				window: flags.window,
				file: flags.file,
				all: flags.all,
				prune: flags.prune,
				relay: flags.relay,
				json: flags.json,
			});
		} catch (error) {
			if (!(error instanceof WorkspaceError)) throw error;
			process.stderr.write(`browser-workspace: ${error.message}\n`);
			process.exitCode = 1;
		}
	}
}
