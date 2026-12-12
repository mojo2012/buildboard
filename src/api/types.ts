/**
 * Types of the data the app reads from the Jenkins API.
 */
import type { JenkinsItemType } from "#app/api/itemTypes.ts";

export type { JenkinsItemType } from "#app/api/itemTypes.ts";

export interface JenkinsConnection {
	/** URL the API is called at: Jenkins' root, or a proxy to it */
	baseUrl: string;
	/** Basic auth; without them, the browser's Jenkins session is used (app served by Jenkins) */
	username?: string;
	apiToken?: string;
	/** Path of Jenkins' root in the URLs Jenkins returns (e.g. "/jenkins/"); default: the path of baseUrl */
	jenkinsRootPath?: string;
}

export interface JenkinsItemBase {
	_class: string;
	name: string;
	fullName: string;
	displayName: string;
	fullDisplayName: string;
	url: string;
	description?: string;
	type: JenkinsItemType;
}

/** An item containing other items: folder, organization folder or multibranch project */
export interface JenkinsContainer extends JenkinsItemBase {
	type: "folder" | "organization-folder" | "multibranch";
	jobs: JenkinsItem[];
}

/** A buildable item (pipeline, freestyle project, branch of a multibranch project, ...) */
export interface JenkinsJob extends JenkinsItemBase {
	type: "workflow-job" | "freestyle-project" | "matrix-project" | "other-job";
	/** Jenkins status color of the last build, e.g. "blue", "red", "yellow_anime" (building) */
	color?: string;
	buildable: boolean;
}

export type JenkinsItem = JenkinsContainer | JenkinsJob;

export interface JenkinsBuild {
	/** e.g. org.jenkinsci.plugins.workflow.job.WorkflowRun (pipeline) or hudson.model.FreeStyleBuild */
	_class?: string;
	id: string | null;
	number: number;
	url: string;
	result?: "SUCCESS" | "FAILURE" | "UNSTABLE" | "ABORTED" | "NOT_BUILT" | "IN_PROGRESS";
	building: boolean;
	timestamp: number;
	duration: number;
	estimatedDuration: number;
	builtOn?: string;
	actions?: any[];
}

export interface JenkinsChangeSetItem {
	commitId: string;
	msg: string;
	timestamp: number;
	author?: { fullName: string };
}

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

/**
 * A parameter definition, as used both for build parameters (before a build starts)
 * and for input steps (while a pipeline waits for input).
 */
export interface JenkinsParameterDefinition {
	/** Jenkins class short name, e.g. "BooleanParameterDefinition", "ChoiceParameterDefinition" */
	type: string;
	name: string;
	description?: string;
	defaultValue?: string | boolean;
	choices?: string[];
}

export type JenkinsParameterValues = Record<string, string | boolean>;

/** An input step a running pipeline is waiting for */
export interface JenkinsPendingInput {
	id: string;
	message: string;
	proceedText: string;
	parameters: JenkinsParameterDefinition[];
	/** Relative URL of the input, e.g. /job/x/15/input/<id>/ */
	inputUrl: string;
}

/** Something currently running on an executor: a build or a multibranch/organization scan */
export interface JenkinsRunningItem {
	kind: "build" | "scan";
	/** Absolute Jenkins URL of the build or scan */
	url: string;
	/** Full name of the job (build) or of the scanned project (scan), e.g. "Build/app/develop" */
	jobFullName: string;
	/** Human readable name, e.g. "Build » app » develop #301" */
	displayName: string;
	number?: number;
	timestamp?: number;
	estimatedDuration?: number;
	/** Progress in percent as estimated by Jenkins, -1 if unknown */
	progress: number;
}

export interface JenkinsQueuedItem {
	id: number;
	url: string;
	jobFullName: string;
	displayName: string;
	/** Why the item is waiting, e.g. "Waiting for next available executor" */
	why?: string;
	inQueueSince: number;
	stuck: boolean;
}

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

/** A stored credential (only id and description, never the secret) */
export interface JenkinsCredential {
	id: string;
	displayName: string;
	/** e.g. "Username with password", "SSH Username with private key", "Secret text" */
	typeName: string;
}

/** State of the branch indexing (multibranch scan), read from its log */
export interface JenkinsScanStatus {
	running: boolean;
	/** e.g. "SUCCESS", "FAILURE"; undefined while running or if never scanned */
	result?: string;
	startedAt?: number;
	/** Duration as written by Jenkins, e.g. "20 sec" */
	duration?: string;
	/** What the scan found per branch (by decoded name, e.g. "feature/x"); only once it finished */
	branches?: Record<string, JenkinsBranchScanResult>;
}

export interface JenkinsBranchScanResult {
	/** New commits since the last scan (or a new branch) */
	changed: boolean;
	/** Jenkins started a build for it (depends on the project's build strategies) */
	buildScheduled: boolean;
}

/** Timing of a pipeline stage (from the Pipeline Stage View plugin) */
export interface JenkinsStageTiming {
	name: string;
	/** e.g. "SUCCESS", "FAILED", "IN_PROGRESS", "NOT_EXECUTED" */
	status: string;
	startTimeMillis: number;
	durationMillis: number;
}

export interface ConsoleOutputChunk {
	text: string;
	/** Byte offset to continue reading from */
	size: number;
	/** true while the build is still writing to its log */
	moreData: boolean;
}

/** The user the app is connected as */
export interface JenkinsUser {
	id: string;
	fullName: string;
	description?: string;
	email?: string;
	/** Profile page in Jenkins, e.g. https://jenkins.example.com/user/admin */
	url: string;
}

/** Logo, name and title of Jenkins' page header (e.g. set with the Customizable Header plugin) */
export interface JenkinsBranding {
	/** Image URL (also a data: URL for an inline SVG logo) */
	logoUrl?: string;
	/** e.g. "Jenkins" or the configured "eFriends" */
	name: string;
	/** Optional title next to it, e.g. "CI" */
	title?: string;
	/** Colors of Jenkins' header, if its theme sets them (CSS colors, e.g. "#ffcd1c") */
	headerBackground?: string;
	headerColor?: string;
	/** Accent color for buttons and highlights; defaults to the header background */
	primaryColor?: string;
}
