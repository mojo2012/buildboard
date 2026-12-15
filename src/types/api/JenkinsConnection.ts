export interface JenkinsConnection {
	/** URL the API is called at: Jenkins' root, or a proxy to it */
	baseUrl: string;
	/** Basic auth; without them, the browser's Jenkins session is used (app served by Jenkins) */
	username?: string;
	apiToken?: string;
	/** Path of Jenkins' root in the URLs Jenkins returns (e.g. "/jenkins/"); default: the path of baseUrl */
	jenkinsRootPath?: string;
}
