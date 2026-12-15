import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";
import type { JenkinsChangeSetItem } from "#app/types/api/JenkinsChangeSetItem.ts";

export interface JenkinsBuildDetails extends JenkinsBuild {
	displayName: string;
	fullDisplayName: string;
	description: string | null;
	artifacts?: Array<{
		displayPath: string;
		fileName: string;
		relativePath: string;
	}>;
	changeSets?: Array<{ kind?: string; items: JenkinsChangeSetItem[] }>;
}
