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
