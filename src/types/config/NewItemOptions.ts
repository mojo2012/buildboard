import type { NewItemKind } from "#app/types/config/NewItemKind.ts";

export interface NewItemOptions {
	kind: NewItemKind;
	description: string;
	repositoryUrl: string;
	credentialsId: string;
	/** Path of the Jenkinsfile in the repository */
	scriptPath: string;
	/** Branch to build, e.g. "main" (pipeline and freestyle) */
	branch: string;
	/** Multibranch: scan the repository for new/deleted branches once a day */
	periodicScan: boolean;
}
