/**
 * Where the app runs: the dev server (Vite proxy, credentials from .env.local), inside Jenkins
 * as plugin (built with `vite build --mode plugin`, see jenkins-plugin/), or standalone in a
 * Docker container (built with `vite build --mode standalone`, served by server/index.mjs,
 * which proxies Jenkins and holds the API token in a server-side session).
 */

/** Served by the Jenkins plugin: uses the browser's Jenkins session instead of an API token */
export const IS_PLUGIN = import.meta.env.VITE_JENKINS_MODE === "plugin";

/** Served by the standalone container: login mask, then the container proxies Jenkins */
export const IS_STANDALONE = import.meta.env.VITE_JENKINS_MODE === "standalone";

/**
 * Path the app is served at: "/" on the dev server and standalone; in the plugin e.g. "/ui/" or
 * "/jenkins/ui/" (Jenkins may run below a path). The plugin puts it into a meta tag of the page.
 */
export const APP_BASE_PATH = IS_PLUGIN
	? (document.querySelector<HTMLMetaElement>('meta[name="buildboard-base"]')?.content ?? "/ui/")
	: import.meta.env.BASE_URL;

/** URL of a file in public/, e.g. publicUrl("icons/folder.svg") */
export function publicUrl(path: string): string {
	return APP_BASE_PATH + path;
}
