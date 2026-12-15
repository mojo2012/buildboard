import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";

/** A branch job of a multibranch project, with its last build */
export interface JenkinsBranchSummary {
	/** Jenkins job name, e.g. "feature%2FINNO-1118" */
	name: string;
	/** Branch name as in git, e.g. "feature/INNO-1118" */
	displayName: string;
	fullName: string;
	url: string;
	color?: string;
	buildable: boolean;
	/** The branch job asks for build parameters before starting */
	hasParameters: boolean;
	lastBuild?: JenkinsBuild;
}
