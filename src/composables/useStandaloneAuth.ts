import { APP_BASE_PATH, IS_STANDALONE } from "#app/config/runtime.ts";
import { readonly, ref } from "vue";

/**
 * Login state of the standalone container. The API token never reaches the
 * browser: it is sent once to the container's /auth/login, checked there
 * against Jenkins and kept in a server-side session (httpOnly cookie).
 */
export interface StandaloneSession {
	authenticated: boolean;
	/** Jenkins base URL the session is connected to, e.g. "https://jenkins.example.com" */
	host?: string;
	username?: string;
	/** Path of Jenkins' root on its host ("/" or e.g. "/jenkins"), for absolute Jenkins URLs */
	jenkinsRootPath?: string;
	/** Host the container suggests in the login mask (BUILDBOARD_JENKINS_HOST) */
	defaultHost?: string;
}

const session = ref<StandaloneSession | null>(IS_STANDALONE ? null : { authenticated: true });

function authUrl(path: string): string {
	return new URL(path, new URL(APP_BASE_PATH, window.location.origin)).toString();
}

async function authRequest(path: string, init?: RequestInit): Promise<StandaloneSession> {
	const response = await fetch(authUrl(path), {
		...init,
		headers: { "Content-Type": "application/json", ...init?.headers },
	});
	const data = (await response.json().catch(() => ({}))) as StandaloneSession & { error?: string };
	if (!response.ok) {
		// A 404 here means the page is not served by the standalone server (e.g. plain
		// `npm run dev` without the backend): the login must go to the container, which
		// then connects to the entered Jenkins host
		throw new Error(
			data.error ??
				(response.status === 404
					? "Standalone server not reachable: start the container (docker compose up) or use npm run dev:standalone with the backend running."
					: `Login failed (HTTP ${response.status}).`)
		);
	}
	return data;
}

/** Asks the container whether this browser already has a session; called once at startup */
export async function initStandaloneAuth(): Promise<StandaloneSession> {
	if (!IS_STANDALONE) return session.value!;
	try {
		session.value = await authRequest("auth/session");
	} catch {
		session.value = { authenticated: false };
	}
	return session.value;
}

export function useStandaloneAuth() {
	return readonly(session);
}

/** Logs in against the container, which checks the token against Jenkins */
export async function loginStandalone(host: string, username: string, apiToken: string): Promise<StandaloneSession> {
	session.value = await authRequest("auth/login", {
		method: "POST",
		body: JSON.stringify({ host, username, apiToken }),
	});
	return session.value;
}

/** Deletes the server-side session and returns to the login mask (fresh page, no leftovers) */
export async function logoutStandalone(): Promise<void> {
	try {
		await authRequest("auth/logout", { method: "POST" });
	} finally {
		window.location.assign(APP_BASE_PATH);
	}
}
