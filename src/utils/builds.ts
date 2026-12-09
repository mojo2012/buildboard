import type { JenkinsBuild } from "#app/api/JenkinsApi.ts";
import { formatDuration } from "#app/utils/format.ts";

/** The build is paused at an input step */
export function isWaitingForInput(build: JenkinsBuild): boolean {
	return build.building && (build.actions ?? []).some((action) => action?.waitingForInput === true);
}

/** User who started the build, if a user did */
export function startedBy(build: JenkinsBuild): string | undefined {
	return build.actions?.find((action) => action?.causes)?.causes?.find((cause: { userName?: string }) => cause.userName)?.userName;
}

/** Duration so far for running builds, otherwise the final duration */
export function buildDuration(build: Pick<JenkinsBuild, "building" | "timestamp" | "duration">): string {
	return formatDuration(build.building ? Date.now() - build.timestamp : build.duration);
}

/** Pipeline build: can be stopped harder when it doesn't react to cancel (see cancelBuild) */
export function isPipelineBuild(build: JenkinsBuild): boolean {
	return build._class === "org.jenkinsci.plugins.workflow.job.WorkflowRun";
}

/** Actions on a build that take a while; cancel, terminate and kill stop the build, each harder */
export type BuildAction = "cancel" | "terminate" | "kill" | "delete";

export interface PendingBuildAction {
	action: BuildAction;
	/** A harder stop offered because the build is still running after a while */
	escalation?: "terminate" | "kill";
}

export const isStopAction = (action: BuildAction) => action !== "delete";
