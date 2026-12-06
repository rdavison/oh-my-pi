import index from "./index.html";
import { getDashboard } from "./src/server/local-services";

const PROD = process.env.NODE_ENV === "production";
const PORT = Number(process.env.PORT ?? 4173);
const DIST = `${import.meta.dir}/dist`;
const HOST = "127.0.0.1";

const config = {
	host: HOST,
	port: PORT,
	name: "utils-web",
	command: PROD ? "bun run start" : "bun run dev",
	cwd: process.cwd(),
};

async function services(): Promise<Response> {
	try {
		const dashboard = await getDashboard(config);
		return Response.json(dashboard, { headers: { "cache-control": "no-store" } });
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return Response.json(
			{ generated_at: new Date().toISOString(), services: [], errors: [message], error: message },
			{ status: 500, headers: { "cache-control": "no-store" } },
		);
	}
}

async function staticRoute(request: Request): Promise<Response> {
	const pathname = decodeURIComponent(new URL(request.url).pathname);
	const candidate = new URL(`.${pathname}`, `file://${DIST}/`);
	if (candidate.pathname.startsWith(`${DIST}/`) && pathname !== "/") {
		const file = Bun.file(candidate.pathname);
		if (await file.exists()) return new Response(file);
	}
	return new Response(Bun.file(`${DIST}/index.html`), {
		headers: { "content-type": "text/html;charset=utf-8", "cache-control": "no-cache" },
	});
}

const server = Bun.serve({
	hostname: HOST,
	port: PORT,
	development: !PROD,
	routes: {
		"/api/servers": { GET: services },
		"/*": PROD ? staticRoute : index,
	},
});

console.log(
	`utils-web on http://localhost:${server.port}${PROD ? "" : " (dev)"} · local services discovery via ps/lsof`,
);
