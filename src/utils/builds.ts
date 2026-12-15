import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";
import { formatDuration } from "#app/utils/format.ts";
import type { BuildAction } from "#app/types/utils/BuildAction.ts";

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

export const isStopAction = (action: BuildAction) => action !== "delete";
