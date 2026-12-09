import { JenkinsApi } from "#app/api/JenkinsApi.ts";
import { APP_BASE_PATH, IS_PLUGIN } from "#app/config/runtime.ts";

let instance: JenkinsApi | null = null;

/**
 * URL of Jenkins' root as the app reaches it: in Jenkins one level above the app ("<root>/ui/"),
 * on the dev server the Vite proxy (a relative VITE_JENKINS_SERVER such as "/jenkins/" resolves
 * against the current origin, regardless of which port the dev server runs on)
 */
export const JENKINS_URL = IS_PLUGIN
	? new URL("../", new URL(APP_BASE_PATH, window.location.origin)).toString()
	: new URL(import.meta.env.VITE_JENKINS_SERVER, window.location.origin).toString();

/** Creates the API client; called once at startup (main.ts) */
export function initJenkinsApi(): JenkinsApi {
	instance = new JenkinsApi(
		IS_PLUGIN
			? // The browser's Jenkins session authenticates
				{ baseUrl: JENKINS_URL }
			: {
					baseUrl: JENKINS_URL,
					username: import.meta.env.VITE_JENKINS_USER,
					apiToken: import.meta.env.VITE_JENKINS_API_TOKEN,
					// Jenkins itself runs at the root of its domain, not below the proxy's /jenkins/
					jenkinsRootPath: "/",
				}
	);
	return instance;
}

/** The API client */
export function useJenkinsApi(): JenkinsApi {
	if (!instance) throw new Error("Jenkins API not initialized");
	return instance;
}
