import type { JenkinsItemBase } from "#app/types/api/JenkinsItemBase.ts";

/** A buildable item (pipeline, freestyle project, branch of a multibranch project, ...) */
export interface JenkinsJob extends JenkinsItemBase {
	type: "workflow-job" | "freestyle-project" | "matrix-project" | "other-job";
	/** Jenkins status color of the last build, e.g. "blue", "red", "yellow_anime" (building) */
	color?: string;
	buildable: boolean;
}
