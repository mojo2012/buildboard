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
