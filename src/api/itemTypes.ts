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

interface ItemTypeInfo {
	/** Jenkins class names ("_class") of this type */
	classes: string[];
	/** Contains other items ("jobs") */
	container: boolean;
	/** Page shown when the item is opened: build list, project page or none */
	page: "job" | "project" | null;
}

const ITEM_TYPES: Record<JenkinsItemType, ItemTypeInfo> = {
	folder: { classes: ["com.cloudbees.hudson.plugins.folder.Folder"], container: true, page: null },
	"organization-folder": { classes: ["jenkins.branch.OrganizationFolder"], container: true, page: null },
	multibranch: {
		classes: ["org.jenkinsci.plugins.workflow.multibranch.WorkflowMultiBranchProject"],
		container: true,
		page: "project",
	},
	"workflow-job": { classes: ["org.jenkinsci.plugins.workflow.job.WorkflowJob"], container: false, page: "job" },
	"freestyle-project": { classes: ["hudson.model.FreeStyleProject"], container: false, page: "job" },
	"matrix-project": { classes: ["hudson.matrix.MatrixProject"], container: false, page: "job" },
	"other-job": { classes: [], container: false, page: "job" },
};

const typeByClass = new Map(
	Object.entries(ITEM_TYPES).flatMap(([type, info]) => info.classes.map((cls) => [cls, type as JenkinsItemType]))
);

/** Item type of a Jenkins class name ("_class") */
export function itemTypeOf(className: string): JenkinsItemType {
	return typeByClass.get(className) ?? "other-job";
}

/** The item contains other items ("jobs") */
export function isContainerType(type: JenkinsItemType): boolean {
	return ITEM_TYPES[type].container;
}

/** Which page an item type gets when opened; null if it has none (e.g. folders) */
export function pageKind(type: JenkinsItemType): "job" | "project" | null {
	return ITEM_TYPES[type].page;
}
