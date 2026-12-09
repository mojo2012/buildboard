import { JenkinsApi } from "#app/api/JenkinsApi.ts";

let instance: JenkinsApi | null = null;

/** Creates the API client; called once at startup (main.ts) */
export function initJenkinsApi(): JenkinsApi {
	instance = new JenkinsApi({
		username: import.meta.env.VITE_JENKINS_USER,
		apiToken: import.meta.env.VITE_JENKINS_API_TOKEN,
		// Relative URLs (e.g. "/jenkins/") resolve against the current origin,
		// so the Vite proxy is used regardless of which port the dev server runs on.
		baseUrl: new URL(import.meta.env.VITE_JENKINS_SERVER, window.location.origin).toString(),
	});
	return instance;
}

/** The API client */
export function useJenkinsApi(): JenkinsApi {
	if (!instance) throw new Error("Jenkins API not initialized");
	return instance;
}
