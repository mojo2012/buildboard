import type { JenkinsBuildParameter } from "#app/types/api/JenkinsBuildParameter.ts";

export interface JenkinsBuildAction {
	_class?: string;
	causes?: Array<{ shortDescription?: string; userId?: string; userName?: string }>;
	waitingForInput?: boolean;
	parameters?: JenkinsBuildParameter[];
	waitingDurationMillis?: number;
	remoteUrls?: string[];
	lastBuiltRevision?: { SHA1?: string; branch?: Array<{ name?: string }> };
}
