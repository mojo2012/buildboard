import type { ViteDevServer } from "vite";
import type { Server } from "node:http";

export type StandaloneServer = Server & {
	/** Dev mode: serve the frontend from source through Vite on this server */
	attachVite: () => Promise<ViteDevServer>;
}
