/**
 * Where the app runs: the dev server (Vite proxy, credentials from .env.local) or inside Jenkins
 * as plugin (built with `vite build --mode plugin`, see jenkins-plugin/).
 */

/** Served by the Jenkins plugin: uses the browser's Jenkins session instead of an API token */
export const IS_PLUGIN = import.meta.env.MODE === "plugin";

/**
 * Path the app is served at: "/" on the dev server; in the plugin e.g. "/ui/" or "/jenkins/ui/"
 * (Jenkins may run below a path). The plugin puts it into a meta tag of the page.
 */
export const APP_BASE_PATH = IS_PLUGIN
	? (document.querySelector<HTMLMetaElement>('meta[name="jenkins-vue-base"]')?.content ?? "/ui/")
	: import.meta.env.BASE_URL;

/** URL of a file in public/, e.g. publicUrl("icons/folder.svg") */
export function publicUrl(path: string): string {
	return APP_BASE_PATH + path;
}
