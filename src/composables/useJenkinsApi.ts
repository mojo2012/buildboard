import { JenkinsApi } from "#app/api/JenkinsApi.ts";

let jenkinsApiInstance: JenkinsApi | null = null;

export function useJenkinsApi(baseUrl?: string): JenkinsApi {
	if (baseUrl) {
		jenkinsApiInstance = new JenkinsApi({
			username: import.meta.env.VITE_JENKINS_USER,
			apiToken: import.meta.env.VITE_JENKINS_API_TOKEN,
			baseUrl: baseUrl,
		});
	}

	if (jenkinsApiInstance) {
		return jenkinsApiInstance!;
	} else {
		throw new Error("Jenkins API not initialized");
	}
}
