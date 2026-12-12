/**
 * Vercel serverless entry point for the standalone backend.
 *
 * vercel.json rewrites /auth/*, /jenkins/* and /healthz to this function
 * (the original path arrives as ?__route=...); everything else is the
 * static standalone build. Sessions are encrypted into the cookie, because
 * serverless requests may hit different processes (see server/index.ts).
 * Requires BUILDBOARD_SESSION_SECRET in the Vercel project settings.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { createStandaloneServer } from "../server/index.js";

// Behind Vercel's HTTPS edge: mark the session cookie Secure
process.env.BUILDBOARD_TRUST_PROXY ??= "1";

const server = createStandaloneServer({ sessionStore: "cookie", quiet: true });

export default function handler(req: IncomingMessage, res: ServerResponse): void {
	const url = new URL(req.url ?? "/", "http://localhost");
	const route = url.searchParams.get("__route") ?? "/";
	url.searchParams.delete("__route");
	req.url = route + (url.searchParams.size > 0 ? `?${url.searchParams}` : "");
	server.emit("request", req, res);
}
