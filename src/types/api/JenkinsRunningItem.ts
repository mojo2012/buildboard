/** Something currently running on an executor: a build or a multibranch/organization scan */
export interface JenkinsRunningItem {
	kind: "build" | "scan";
	/** Absolute Jenkins URL of the build or scan */
	url: string;
	/** Full name of the job (build) or of the scanned project (scan), e.g. "Build/app/develop" */
	jobFullName: string;
	/** Human readable name, e.g. "Build » app » develop #301" */
	displayName: string;
	number?: number;
	timestamp?: number;
	estimatedDuration?: number;
	/** Progress in percent as estimated by Jenkins, -1 if unknown */
	progress: number;
}
