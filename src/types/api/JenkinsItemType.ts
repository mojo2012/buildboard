/**
 * The Jenkins item types the app knows, in one place: how they are recognized (by "_class")
 * and what the app does with them. Everything else (navigation, routing, folders for new
 * items) is derived from this table.
 */

export type JenkinsItemType =
	| "folder"
	| "organization-folder"
	| "multibranch"
	| "workflow-job"
	| "freestyle-project"
	| "matrix-project"
	/** Any other buildable item (e.g. a Maven project), shown with the build list */
	| "other-job";
