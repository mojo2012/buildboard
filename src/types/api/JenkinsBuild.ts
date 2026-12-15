import type { JenkinsBuildAction } from "#app/types/api/JenkinsBuildAction.ts";

export interface JenkinsBuild {
	/** e.g. org.jenkinsci.plugins.workflow.job.WorkflowRun (pipeline) or hudson.model.FreeStyleBuild */
	_class?: string;
	id: string | null;
	number: number;
	url: string;
	result?: "SUCCESS" | "FAILURE" | "UNSTABLE" | "ABORTED" | "NOT_BUILT" | "IN_PROGRESS";
	building: boolean;
	timestamp: number;
	duration: number;
	estimatedDuration: number;
	builtOn?: string;
	actions?: JenkinsBuildAction[];
}
