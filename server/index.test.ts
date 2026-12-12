import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createStandaloneServer, normalizeJenkinsHost } from "./index.ts";

const TOKEN = "secret-api-token";
const BASIC = `Basic ${Buffer.from(`matthias:${TOKEN}`).toString("base64")}`;

/** A tiny Jenkins: /me, crumb issuer, an API endpoint and a redirecting action */
function mockJenkins() {
	interface Seen {
		method: string | undefined;
		url: string | undefined;
		authorization: string | undefined;
		crumb: string | string[] | undefined;
	}
	const seen: Seen[] = [];
	const server = createServer((req, res) => {
		seen.push({ method: req.method, url: req.url, authorization: req.headers.authorization, crumb: req.headers["jenkins-crumb"] });
		const json = (status: number, body: unknown) => {
			res.writeHead(status, { "Content-Type": "application/json" });
			res.end(JSON.stringify(body));
		};
		if (req.headers.authorization !== BASIC) return json(401, {});
		if (req.url?.startsWith("/me/api/json")) return json(200, { id: "matthias", fullName: "Matthias" });
		if (req.url === "/crumbIssuer/api/json") return json(200, { crumbRequestField: "Jenkins-Crumb", crumb: "crumb-value" });
		if (req.url?.startsWith("/api/json")) return json(200, { jobs: [] });
		if (req.url === "/job/x/build" && req.method === "POST") {
			res.writeHead(302, { Location: "/job/x/" });
			return res.end();
		}
		return json(404, {});
	});
	return { server, seen };
}

async function listen(server: Server): Promise<string> {
	await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
	const address = server.address();
	if (!address || typeof address === "string") throw new Error("Server has no port");
	return `http://127.0.0.1:${address.port}`;
}

async function setup(env: Record<string, string> = {}, options: { sessionStore?: "memory" | "cookie" } = {}) {
	const jenkins = mockJenkins();
	const jenkinsUrl = await listen(jenkins.server);
	const staticDir = await mkdtemp(path.join(os.tmpdir(), "buildboard-static-"));
	await writeFile(path.join(staticDir, "index.html"), "<title>Buildboard</title>");
	const app = createStandaloneServer({
		staticDir,
		quiet: true,
		...options,
		env: { BUILDBOARD_SESSION_SECRET: "test-secret", ...env },
	});
	const appUrl = await listen(app);
	return { jenkins, jenkinsUrl, app, appUrl };
}

async function login(appUrl: string, host: string, apiToken = TOKEN) {
	return fetch(`${appUrl}/auth/login`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ host, username: "matthias", apiToken }),
	});
}

test("normalizeJenkinsHost accepts hosts and rejects credentials and other schemes", () => {
	assert.equal(normalizeJenkinsHost("jenkins.example.com"), "https://jenkins.example.com");
	assert.equal(normalizeJenkinsHost("https://host.example/jenkins/"), "https://host.example/jenkins");
	assert.throws(() => normalizeJenkinsHost("https://user:pass@host.example"), /without user name/);
	assert.throws(() => normalizeJenkinsHost("ftp://host.example"), /Only http and https/);
	assert.throws(() => normalizeJenkinsHost(""), /enter the Jenkins host/);
});

test("login, session, proxy with auth and crumb, logout", async (t) => {
	const { jenkins, jenkinsUrl, app, appUrl } = await setup();
	t.after(() => {
		app.close();
		jenkins.server.close();
	});

	// No session yet: proxy refuses, session endpoint says so
	assert.equal((await fetch(`${appUrl}/jenkins/api/json`)).status, 401);
	assert.deepEqual(await (await fetch(`${appUrl}/auth/session`)).json(), { authenticated: false, defaultHost: "" });

	// Wrong token is rejected by Jenkins and creates no session
	assert.equal((await login(appUrl, jenkinsUrl, "wrong")).status, 401);

	const response = await login(appUrl, jenkinsUrl);
	assert.equal(response.status, 200);
	const cookie = response.headers.get("set-cookie");
	assert.ok(cookie);
	assert.match(cookie, /HttpOnly/);
	assert.match(cookie, /SameSite=Lax/);
	const sessionCookie = cookie.split(";")[0];
	const body = (await response.json()) as { authenticated: boolean; host: string };
	assert.equal(body.authenticated, true);
	assert.equal(body.host, jenkinsUrl);
	assert.ok(!JSON.stringify(body).includes(TOKEN), "token must not reach the browser");

	const session = (await (await fetch(`${appUrl}/auth/session`, { headers: { Cookie: sessionCookie } })).json()) as {
		username: string;
	};
	assert.equal(session.username, "matthias");

	// API calls are proxied with the session's credentials
	const api = await fetch(`${appUrl}/jenkins/api/json?tree=jobs`, { headers: { Cookie: sessionCookie } });
	assert.equal(api.status, 200);
	assert.deepEqual(await api.json(), { jobs: [] });

	// POSTs get a crumb from the server and redirects stay inside the proxy
	const build = await fetch(`${appUrl}/jenkins/job/x/build`, {
		method: "POST",
		headers: { Cookie: sessionCookie },
		redirect: "manual",
	});
	assert.equal(build.status, 302);
	assert.equal(build.headers.get("location"), "/jenkins/job/x/");
	const post = jenkins.seen.find((entry) => entry.url === "/job/x/build");
	assert.ok(post);
	assert.equal(post.authorization, BASIC);
	assert.equal(post.crumb, "crumb-value");

	// Logout deletes the session
	await fetch(`${appUrl}/auth/logout`, { method: "POST", headers: { Cookie: sessionCookie } });
	assert.equal((await fetch(`${appUrl}/jenkins/api/json`, { headers: { Cookie: sessionCookie } })).status, 401);

	// The app itself is served, including SPA fallback for item paths
	assert.match(await (await fetch(`${appUrl}/`)).text(), /Buildboard/);
	assert.match(await (await fetch(`${appUrl}/Folder/project/branch`)).text(), /Buildboard/);
});

test("allowlist rejects other Jenkins hosts", async (t) => {
	const { jenkins, jenkinsUrl, app, appUrl } = await setup({ BUILDBOARD_ALLOWED_HOSTS: "jenkins.example.com" });
	t.after(() => {
		app.close();
		jenkins.server.close();
	});
	const response = await login(appUrl, jenkinsUrl);
	assert.equal(response.status, 403);
	assert.match(((await response.json()) as { error: string }).error, /not allowed/);
});

test("cookie sessions work across server instances (serverless)", async (t) => {
	const first = await setup({}, { sessionStore: "cookie" });
	const second = await setup({}, { sessionStore: "cookie" });
	t.after(() => {
		first.app.close();
		first.jenkins.server.close();
		second.app.close();
		second.jenkins.server.close();
	});

	const response = await login(first.appUrl, first.jenkinsUrl);
	assert.equal(response.status, 200);
	const cookie = response.headers.get("set-cookie");
	assert.ok(cookie);
	assert.ok(!cookie.includes(TOKEN), "token must not be readable in the cookie");
	const sessionCookie = cookie.split(";")[0];

	// Another instance (same secret) accepts the session and proxies
	const session = (await (
		await fetch(`${second.appUrl}/auth/session`, { headers: { Cookie: sessionCookie } })
	).json()) as { authenticated: boolean; username: string };
	assert.equal(session.authenticated, true);
	assert.equal(session.username, "matthias");
	const api = await fetch(`${second.appUrl}/jenkins/api/json`, { headers: { Cookie: sessionCookie } });
	assert.equal(api.status, 200);
});
