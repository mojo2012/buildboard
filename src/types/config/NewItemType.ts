import type { NewItemKind } from "#app/types/config/NewItemKind.ts";

export interface NewItemType {
	kind: NewItemKind;
	label: string;
	description: string;
	/** Repository: required, optional or not applicable */
	repository: "required" | "optional" | "none";
	/** The item runs a Jenkinsfile from the repository */
	usesScriptPath: boolean;
	/** Builds a single branch (instead of discovering all of them) */
	usesBranch: boolean;
	/** Class of the item type; Jenkins offers it only if its plugin is installed */
	itemClass: string;
	/** Plugin that provides the item type, for the hint when it's missing */
	plugin: string;
	/** The config uses the Git plugin (for the repository) */
	requiresGit: boolean;
}
