/**
 * Standalone server for Buildboard (BUILDBOARD_MODE=standalone).
 *
 * Serves the built app and proxies every Jenkins API call, so the browser never
 * talks to Jenkins directly (no CORS, no token in browser JavaScript):
 *
 *   Browser -> this container -> Jenkins
 *
 * The user logs in with a Jenkins host, user name and API token. The token is
 * checked against Jenkins, then bound to an httpOnly session cookie: kept in
 * this process's memory by default, or (serverless hosting without a shared
 * process, e.g. Vercel) encrypted into the cookie itself. It is never sent
 * back to the browser in plain text and never logged.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer as createHttpServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { ViteDevServer } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SESSION_COOKIE = "buildboard_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_TIMEOUT_MS = 10_000;
const PROXY_TIMEOUT_MS = 60_000;
const MAX_BODY_BYTES = 10 * 1024 * 1024;
const LOGIN_ATTEMPTS_PER_MINUTE = 10;

const MIME_TYPES: Record<string, string> = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".svg": "image/svg+xml",
	".png": "image/png",
	".ico": "image/x-icon",
	".woff2": "font/woff2",
	".txt": "text/plain; charset=utf-8",
	".map": "application/json; charset=utf-8",
};

/** Headers that must not be forwarded in either direction */
const HOP_BY_HOP = new Set([
	"connection",
	"keep-alive",
	"proxy-authenticate",
	"proxy-authorization",
	"te",
	"trailer",
	"transfer-encoding",
	"upgrade",
	"host",
	"cookie",
	"content-length",
]);

interface Session {
	host: string;
	/** Path Jenkins runs below, e.g. "/jenkins" ("" at the root) */
	rootPath: string;
	username: string;
	token: string;
	crumb: Record<string, string> | null;
	expiresAt: number;
}

export interface StandaloneServerOptions {
	env?: NodeJS.ProcessEnv;
	staticDir?: string;
	quiet?: boolean;
	/**
	 * Where sessions live: "memory" (default, one long-running process) or
	 * "cookie" (encrypted into the session cookie; for serverless hosting
	 * where requests may hit different processes). Cookie sessions need
	 * BUILDBOARD_SESSION_SECRET and cannot be revoked server-side on logout.
	 */
	sessionStore?: "memory" | "cookie";
	/** Injectable for tests */
	fetch?: typeof fetch;
}

export type StandaloneServer = Server & {
	/** Dev mode: serve the frontend from source through Vite on this server */
	attachVite: () => Promise<ViteDevServer>;
};

export function createStandaloneServer(options: StandaloneServerOptions = {}): StandaloneServer {
	const env = options.env ?? process.env;
	const serverDir = path.dirname(fileURLToPath(import.meta.url));
	// From source (server/) the app build is in ../dist, compiled (server/dist/) in ../../dist
	const staticDir = path.resolve(
		options.staticDir ??
			env.BUILDBOARD_STATIC_DIR ??
			path.join(serverDir, path.basename(serverDir) === "dist" ? "../.." : "..", "dist")
	);
	const cookieSessions = options.sessionStore === "cookie";
	if (cookieSessions && !env.BUILDBOARD_SESSION_SECRET) {
		throw new Error("BUILDBOARD_SESSION_SECRET must be set for cookie sessions.");
	}
	const sessionSecret = env.BUILDBOARD_SESSION_SECRET || randomBytes(32).toString("hex");
	if (!env.BUILDBOARD_SESSION_SECRET && !options.quiet) {
		console.warn("BUILDBOARD_SESSION_SECRET is not set; sessions will not survive a restart.");
	}
	const trustProxy = env.BUILDBOARD_TRUST_PROXY === "1" || env.BUILDBOARD_TRUST_PROXY === "true";
	const allowedHosts = parseAllowedHosts(env.BUILDBOARD_ALLOWED_HOSTS);
	const defaultHost = env.BUILDBOARD_JENKINS_HOST || "";
	const fetchImpl = options.fetch ?? fetch;

	/** session id -> session (the token only ever lives here) */
	const sessions = new Map<string, Session>();
	/** client address -> timestamps of recent login attempts */
	const loginAttempts = new Map<string, number[]>();

	function sign(sessionId: string): string {
		return createHmac("sha256", sessionSecret).update(sessionId).digest("base64url");
	}

	/** Cookie sessions: the whole session, AES-256-GCM encrypted with the secret */
	function encryptSession(session: Session): string {
		const key = createHash("sha256").update(sessionSecret).digest();
		const iv = randomBytes(12);
		const cipher = createCipheriv("aes-256-gcm", key, iv);
		const data = Buffer.concat([cipher.update(JSON.stringify(session), "utf8"), cipher.final()]);
		return [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url")).join(".");
	}

	function decryptSession(value: string): Session | null {
		try {
			const [iv, tag, data] = value.split(".").map((part) => Buffer.from(part, "base64url"));
			const key = createHash("sha256").update(sessionSecret).digest();
			const decipher = createDecipheriv("aes-256-gcm", key, iv);
			decipher.setAuthTag(tag);
			return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8")) as Session;
		} catch {
			return null;
		}
	}

	function sessionFromRequest(req: IncomingMessage): (Session & { id: string }) | null {
		const cookie = (req.headers.cookie ?? "")
			.split(";")
			.map((part) => part.trim())
			.find((part) => part.startsWith(`${SESSION_COOKIE}=`));
		if (!cookie) return null;
		let value: string;
		try {
			value = decodeURIComponent(cookie.slice(SESSION_COOKIE.length + 1));
		} catch {
			return null;
		}
		if (cookieSessions) {
			const session = decryptSession(value);
			if (!session || session.expiresAt < Date.now()) return null;
			return { id: value, ...session };
		}
		const dot = value.lastIndexOf(".");
		if (dot < 1) return null;
		const id = value.slice(0, dot);
		const signature = Buffer.from(value.slice(dot + 1));
		const expected = Buffer.from(sign(id));
		if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) return null;
		const session = sessions.get(id);
		if (!session || session.expiresAt < Date.now()) {
			sessions.delete(id);
			return null;
		}
		return { id, ...session };
	}

	function isSecureRequest(req: IncomingMessage): boolean {
		if ((req.socket as { encrypted?: boolean }).encrypted) return true;
		const forwarded = req.headers["x-forwarded-proto"];
		return trustProxy && (Array.isArray(forwarded) ? forwarded[0] : (forwarded ?? "")).split(",")[0].trim() === "https";
	}

	function sessionCookie(req: IncomingMessage, id: string | null, maxAgeSeconds: number): string {
		const parts = [
			`${SESSION_COOKIE}=${encodeURIComponent(id ? (cookieSessions ? id : `${id}.${sign(id)}`) : "")}`,
			"Path=/",
			"HttpOnly",
			"SameSite=Lax",
			`Max-Age=${maxAgeSeconds}`,
		];
		if (isSecureRequest(req)) parts.push("Secure");
		return parts.join("; ");
	}

	function sendJson(res: ServerResponse, status: number, body: unknown, extraHeaders: Record<string, string> = {}): void {
		const data = JSON.stringify(body);
		res.writeHead(status, {
			"Content-Type": "application/json; charset=utf-8",
			"Content-Length": Buffer.byteLength(data),
			"Cache-Control": "no-store",
			...extraHeaders,
		});
		res.end(data);
	}

	/** Reads a request body up to the given size; null when it is larger */
	async function readBody(req: IncomingMessage, maxBytes: number): Promise<Buffer | null> {
		const chunks: Buffer[] = [];
		let size = 0;
		for await (const chunk of req) {
			size += (chunk as Buffer).length;
			if (size > maxBytes) return null;
			chunks.push(chunk as Buffer);
		}
		return Buffer.concat(chunks);
	}

	function loginRateLimited(req: IncomingMessage): boolean {
		const key = req.socket.remoteAddress ?? "unknown";
		const now = Date.now();
		const recent = (loginAttempts.get(key) ?? []).filter((at) => now - at < 60_000);
		recent.push(now);
		if (recent.length > 0) loginAttempts.set(key, recent);
		else loginAttempts.delete(key);
		return recent.length > LOGIN_ATTEMPTS_PER_MINUTE;
	}

	/** Fetches from Jenkins, following redirects only within the same origin */
	async function fetchJenkins(
		url: string,
		init: RequestInit,
		timeoutMs: number
	): Promise<{ response: Response; url: string }> {
		let current = url;
		for (let hop = 0; hop <= 3; hop++) {
			const response = await fetchImpl(current, {
				...init,
				redirect: "manual",
				signal: AbortSignal.timeout(timeoutMs),
			});
			const location = response.headers.get("location");
			if (response.status < 300 || response.status >= 400 || !location) return { response, url: current };
			const next = new URL(location, current);
			if (next.origin !== new URL(url).origin) return { response, url: current };
			current = next.toString();
		}
		throw new Error("Too many redirects from Jenkins");
	}

	/** Authorization for Jenkins, plus the Accept header its JSON API wants */
	function jenkinsHeaders(username: string, token: string): Record<string, string> {
		return { Authorization: basicAuth(username, token), Accept: "application/json" };
	}

	/** What the app learns about a session (never the token) */
	function sessionInfo(session: Session & { username: string }) {
		return {
			authenticated: true,
			host: session.host,
			username: session.username,
			jenkinsRootPath: session.rootPath || "/",
		};
	}

	async function handleLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
		if (loginRateLimited(req)) {
			return sendJson(res, 429, { error: "Too many login attempts, please wait a minute." });
		}
		let body: { host?: unknown; username?: unknown; apiToken?: unknown };
		try {
			const raw = await readBody(req, 64 * 1024);
			if (!raw) throw new Error("Request body too large");
			body = JSON.parse(raw.toString("utf8") || "{}") as typeof body;
		} catch {
			return sendJson(res, 400, { error: "Invalid login request." });
		}
		const username = typeof body.username === "string" ? body.username.trim() : "";
		const apiToken = typeof body.apiToken === "string" ? body.apiToken : "";
		if (!username || !apiToken) {
			return sendJson(res, 400, { error: "Please enter your Jenkins user name and API token." });
		}

		let host: string;
		try {
			host = normalizeJenkinsHost(body.host);
		} catch (error) {
			return sendJson(res, 400, { error: error instanceof Error ? error.message : "Invalid Jenkins host." });
		}
		if (allowedHosts.length > 0 && !allowedHosts.some((allowed) => hostMatches(host, allowed))) {
			return sendJson(res, 403, { error: "This Jenkins host is not allowed by this Buildboard instance." });
		}

		// Check the credentials against Jenkins before creating a session
		let me: { id?: string };
		try {
			const { response } = await fetchJenkins(
				`${host}/me/api/json?tree=id,fullName`,
				{ headers: jenkinsHeaders(username, apiToken) },
				LOGIN_TIMEOUT_MS
			);
			if (response.status === 401 || response.status === 403) {
				return sendJson(res, 401, { error: "Jenkins rejected the user name or API token." });
			}
			if (!response.ok) {
				return sendJson(res, 502, { error: `Jenkins answered with HTTP ${response.status} when checking the login.` });
			}
			me = (await response.json()) as { id?: string };
		} catch {
			return sendJson(res, 502, {
				error: "Could not reach Jenkins at this host. Check the host and that this container can reach it (network/VPN).",
			});
		}

		const session: Session = {
			host,
			rootPath: new URL(host).pathname.replace(/\/$/, ""),
			username,
			token: apiToken,
			crumb: null,
			expiresAt: Date.now() + SESSION_TTL_MS,
		};
		const id = cookieSessions ? encryptSession(session) : randomBytes(32).toString("base64url");
		if (!cookieSessions) sessions.set(id, session);
		sendJson(res, 200, sessionInfo({ ...session, username: me.id ?? username }), {
			"Set-Cookie": sessionCookie(req, id, SESSION_TTL_MS / 1000),
		});
	}

	function handleSession(req: IncomingMessage, res: ServerResponse): void {
		const session = sessionFromRequest(req);
		if (!session) return sendJson(res, 200, { authenticated: false, defaultHost });
		sendJson(res, 200, sessionInfo(session));
	}

	function handleLogout(req: IncomingMessage, res: ServerResponse): void {
		const session = sessionFromRequest(req);
		if (session) sessions.delete(session.id);
		sendJson(res, 200, { authenticated: false }, { "Set-Cookie": sessionCookie(req, null, 0) });
	}

	/** The Jenkins crumb for POSTs, fetched with the session's credentials and cached */
	async function crumbHeaders(session: Session & { id: string }): Promise<Record<string, string>> {
		if (session.crumb) return session.crumb;
		try {
			const { response } = await fetchJenkins(
				`${session.host}/crumbIssuer/api/json`,
				{ headers: jenkinsHeaders(session.username, session.token) },
				LOGIN_TIMEOUT_MS
			);
			if (!response.ok) return {};
			const data = (await response.json()) as { crumbRequestField: string; crumb: string };
			const headers = { [data.crumbRequestField]: data.crumb };
			const stored = sessions.get(session.id);
			if (stored) stored.crumb = headers;
			return headers;
		} catch {
			return {};
		}
	}

	async function handleProxy(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
		const session = sessionFromRequest(req);
		if (!session) return sendJson(res, 401, { error: "Not logged in." });

		const targetPath = url.pathname.slice("/jenkins".length) || "/";
		const target = `${session.host}${targetPath}${url.search}`;

		const headers: Record<string, string> = {};
		for (const [name, value] of Object.entries(req.headers)) {
			if (value !== undefined && !HOP_BY_HOP.has(name) && name !== "authorization") {
				headers[name] = Array.isArray(value) ? value.join(", ") : value;
			}
		}
		headers.authorization = basicAuth(session.username, session.token);
		// Jenkins checks the crumb against the session that fetched it; the app fetches its own
		// through this proxy, so only add one when the app did not send one
		if (req.method === "POST" && !Object.keys(headers).some((name) => name.toLowerCase().includes("crumb"))) {
			Object.assign(headers, await crumbHeaders(session));
		}

		let body: Uint8Array | undefined;
		if (req.method !== "GET" && req.method !== "HEAD") {
			body = (await readBody(req, MAX_BODY_BYTES)) ?? undefined;
			if (!body) return sendJson(res, 413, { error: "Request body too large." });
		}

		let response: Response;
		try {
			response = await fetchImpl(target, {
				method: req.method,
				headers,
				body,
				redirect: "manual",
				signal: AbortSignal.timeout(PROXY_TIMEOUT_MS),
			});
		} catch {
			return sendJson(res, 502, { error: "Could not reach Jenkins. Check that this container can reach the Jenkins host." });
		}

		const responseHeaders: Record<string, string> = {};
		response.headers.forEach((value, name) => {
			// fetch already decoded the body; Jenkins' cookies must not reach the browser
			if (HOP_BY_HOP.has(name) || name === "set-cookie" || name === "content-encoding") return;
			responseHeaders[name] = value;
		});
		// Redirects back into the proxy, so the browser stays on this origin
		const location = response.headers.get("location");
		if (location) {
			const resolved = new URL(location, `${session.host}/`);
			if (resolved.origin === new URL(session.host).origin) {
				const rest = resolved.pathname.startsWith(session.rootPath)
					? resolved.pathname.slice(session.rootPath.length)
					: resolved.pathname;
				responseHeaders.location = `/jenkins${rest}${resolved.search}`;
			}
		}

		res.writeHead(response.status, responseHeaders);
		if (req.method === "HEAD" || !response.body) {
			res.end();
			return;
		}
		const reader = response.body.getReader();
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			res.write(value);
		}
		res.end();
	}

	async function handleStatic(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
		const pathname = decodeURIComponent(url.pathname);
		const relative = pathname === "/" ? "index.html" : pathname.slice(1);
		const filePath = path.join(staticDir, relative);
		if (!filePath.startsWith(staticDir + path.sep) && filePath !== staticDir) {
			res.writeHead(403).end("Forbidden");
			return;
		}
		let target = filePath;
		try {
			if (!(await stat(target)).isFile()) throw new Error("not a file");
		} catch {
			// App pages (item paths) get the index, like the Jenkins plugin serves them
			target = path.join(staticDir, "index.html");
		}
		const type = MIME_TYPES[path.extname(target)] ?? "application/octet-stream";
		const cache = target.includes(`${path.sep}assets${path.sep}`)
			? "public, max-age=31536000, immutable"
			: "no-cache";
		res.writeHead(200, { "Content-Type": type, "Cache-Control": cache, "X-Content-Type-Options": "nosniff" });
		if (req.method === "HEAD") {
			res.end();
			return;
		}
		createReadStream(target).pipe(res);
	}

	// In dev mode (npm run dev:standalone) Vite serves the frontend from source
	// through this same server, with hot reload; see attachVite below
	let vite: ViteDevServer | undefined;

	const server = createHttpServer(async (req, res) => {
		try {
			const url = new URL(req.url ?? "/", "http://buildboard.local");
			if (url.pathname === "/healthz") return sendJson(res, 200, { ok: true });
			if (url.pathname === "/auth/login" && req.method === "POST") return await handleLogin(req, res);
			if (url.pathname === "/auth/session" && req.method === "GET") return handleSession(req, res);
			if (url.pathname === "/auth/logout" && req.method === "POST") return handleLogout(req, res);
			if (url.pathname === "/jenkins" || url.pathname.startsWith("/jenkins/")) return await handleProxy(req, res, url);
			if (vite) return vite.middlewares(req, res, () => res.writeHead(404).end("Not found"));
			if (req.method === "GET" || req.method === "HEAD") return await handleStatic(req, res, url);
			res.writeHead(405).end("Method not allowed");
		} catch (error) {
			console.error("Request failed:", error instanceof Error ? error.message : error);
			if (!res.headersSent) sendJson(res, 500, { error: "Internal server error." });
			else res.end();
		}
	});

	/**
	 * Dev mode: loads Vite (a dev dependency, imported lazily so the container
	 * never needs it) in middleware mode on this server. The frontend then comes
	 * from source with hot reload on the same port as /auth and /jenkins, so one
	 * command (npm run dev:standalone) runs everything. Debugging works as with
	 * the plain Vite dev server (source maps, Vue devtools).
	 */
	const standaloneServer = server as StandaloneServer;
	standaloneServer.attachVite = async () => {
		const { createServer: createViteServer } = await import("vite");
		vite = await createViteServer({
			mode: "standalone",
			appType: "spa",
			server: { middlewareMode: true, hmr: { server } },
		});
		return vite;
	};

	return standaloneServer;
}

function basicAuth(username: string, apiToken: string): string {
	return `Basic ${Buffer.from(`${username}:${apiToken}`).toString("base64")}`;
}

/**
 * Normalizes what the user typed ("jenkins.example.com", "https://host/jenkins/")
 * to a Jenkins base URL without trailing slash. Only http/https, no embedded
 * credentials, query or fragment.
 */
export function normalizeJenkinsHost(input: unknown): string {
	const raw = typeof input === "string" ? input.trim() : "";
	if (!raw) throw new Error("Please enter the Jenkins host.");
	let url;
	try {
		url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
	} catch {
		throw new Error("That does not look like a valid Jenkins host.");
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") {
		throw new Error("Only http and https Jenkins hosts are allowed.");
	}
	if (url.username || url.password) throw new Error("Please enter the host without user name or password.");
	if (url.search || url.hash) throw new Error("Please enter the host without query or fragment.");
	return url.origin + url.pathname.replace(/\/+$/, "");
}

function parseAllowedHosts(value: string | undefined): string[] {
	return (value ?? "")
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean)
		.map((entry) => {
			try {
				return normalizeJenkinsHost(entry);
			} catch {
				return entry.toLowerCase();
			}
		});
}

/** An allowlist entry matches the same host (and path prefix, if it has one) */
function hostMatches(host: string, allowed: string): boolean {
	const hostUrl = new URL(host);
	if (!allowed.includes("://")) return hostUrl.hostname.toLowerCase() === allowed;
	const allowedUrl = new URL(allowed);
	return (
		hostUrl.origin === allowedUrl.origin &&
		(hostUrl.pathname === allowedUrl.pathname || hostUrl.pathname.startsWith(`${allowedUrl.pathname}/`))
	);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
	const mode = process.env.BUILDBOARD_MODE ?? "standalone";
	if (mode !== "standalone") {
		console.error(`BUILDBOARD_MODE=${mode} is not served by this server; use "standalone" (the plugin is served by Jenkins).`);
		process.exit(1);
	}
	const port = Number(process.env.PORT ?? 8080);
	const server = createStandaloneServer();
	if (process.env.BUILDBOARD_DEV) await server.attachVite();
	server.listen(port, process.env.HOST ?? "0.0.0.0", () => {
		console.log(`Buildboard standalone is listening on port ${port}.`);
	});
}
