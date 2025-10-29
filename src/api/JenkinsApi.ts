/**
 * Jenkins TypeScript API Client
 *
 * A TypeScript library for interacting with the Jenkins API,
 * focusing on retrieving the hierarchical structure of projects,
 * folders, and build configurations.
 */

import { HttpError } from "#app/api/HttpError.ts";
import { Buffer } from "buffer";

/**
 * Tree node interface for visualization
 */
interface TreeNode {
	id: string;
	name: string;
	type: JenkinsItemType;
	url: string;
	children?: TreeNode[];
}

// Types representing Jenkins structure
export interface JenkinsCredentials {
	username: string;
	apiToken: string;
	baseUrl: string;
}

export type JenkinsItemType =
	| "folder"
	| "workflow-job"
	| "freestyle-project"
	| "pipeline"
	| "multibranch"
	| "organization-folder"
	| "maven-project"
	| "matrix-project";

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

export interface JenkinsFolder extends JenkinsItemBase {
	type: "folder";
	jobs: JenkinsItem[];
}

export interface JenkinsJob extends JenkinsItemBase {
	type: "workflow-job" | "freestyle-project" | "pipeline";
	buildable: boolean;
	inQueue: boolean;
	lastBuild?: JenkinsBuild;
	healthReport: JenkinsHealthReport[];
	builds: JenkinsBuild[];
}

export interface JenkinsMultiBranchPipeline extends JenkinsItemBase {
	type: "multibranch";
	jobs: JenkinsJob[]; // Branches
}

export interface JenkinsOrganizationFolder extends JenkinsItemBase {
	type: "organization-folder";
	jobs: JenkinsMultiBranchPipeline[]; // Repositories
}

export interface JenkinsMatrixProject extends JenkinsItemBase {
	type: "matrix-project";
	axes: {
		name: string;
		values: string[];
	}[];
}

export type JenkinsItem =
	| JenkinsFolder
	| JenkinsJob
	| JenkinsMultiBranchPipeline
	| JenkinsOrganizationFolder
	| JenkinsMatrixProject;

export interface JenkinsBuild {
	id: string | null;
	number: number;
	url: string;
	result?:
		| "SUCCESS"
		| "FAILURE"
		| "UNSTABLE"
		| "ABORTED"
		| "NOT_BUILT"
		| "IN_PROGRESS";
	building: boolean;
	timestamp: number;
	duration: number;
	estimatedDuration: number;
	builtOn?: string;
	actions?: any[];
	changeSet?: object;
	causes?: Array<{
		shortDescription: string;
		userId?: string;
		userName?: string;
	}>;
	expanded?: boolean
}

export interface JenkinsHealthReport {
	description: string;
	score: number;
}

export interface FetchOptions {
	depth?: number; // API depth parameter
	tree?: string; // API tree parameter for filtering
	fetchBuilds?: boolean; // Whether to include build information
	maxItems?: number; // Maximum number of items to fetch
	typeFilter?: JenkinsItemType[];
}

// Interface for raw API responses to avoid using any
export interface JenkinsApiResponse {
	_class: string;
	name: string;
	fullName?: string;
	displayName?: string;
	fullDisplayName?: string;
	url: string;
	description?: string;
	buildable?: boolean;
	inQueue?: boolean;
	healthReport?: Array<{ description: string; score: number }>;
	lastBuild?: {
		id: string;
		number: number;
		url: string;
		result?: string;
		building?: boolean;
		timestamp: number;
		duration: number;
		estimatedDuration: number;
	};
	jobs?: JenkinsApiResponse[];
	axes?: Array<{ name: string; values: string[] }>;
}

export interface JenkinsRootResponse {
	jobs: JenkinsApiResponse[];
}

// Main Jenkins API Client
export class JenkinsApi {
	private credentials: JenkinsCredentials;
	private headers: HeadersInit;

	public constructor(credentials: JenkinsCredentials) {
		this.credentials = credentials;

		// Set up basic authentication headers
		const authString = Buffer.from(
			`${credentials.username}:${credentials.apiToken}`
		).toString("base64");

		this.headers = {
			Authorization: `Basic ${authString}`,
			"Content-Type": "application/json",
			Accept: "application/json",
		};
	}

	private getRelativePath(url?: string): string {
		try {
			// Prüft, ob absolute URL
			const parsed = new URL(url ?? "/");
			return parsed.pathname + parsed.search + parsed.hash;
		} catch {
			// Wenn kein Protokoll vorhanden ist → relative URL
			return url ?? "/";
		}
	}

	/**
	 * Helper methods to make API requests
	 */
	private async doGetRequest<T>(
		path: string,
		params: Record<string, string> = {}
	): Promise<T> {
		return this.doRequest("GET", path, params);
	}

	private async doPostRequest<T>(
		path: string,
		params: Record<string, string> = {},
		data?: Record<string, string>
	): Promise<T> {
		return this.doRequest("POST", path, params, data, true);
	}

	private async doRequest<T>(
		method: "GET" | "POST",
		path: string,
		params: Record<string, string> = {},
		body?: Record<string, string>,
		addCrumbHeaders = false
	): Promise<T> {
		path = this.getRelativePath(path);

		const url = new URL("." + path, this.credentials.baseUrl);

		// Add query parameters
		Object.entries(params).forEach(([key, value]) => {
			url.searchParams.append(key, value);
		});

		const headers = addCrumbHeaders
			? await this.getCrumbHeaders()
			: this.headers;
		const data = body != undefined ? JSON.stringify(body) : null;

		const response = await fetch(url.toString(), {
			method: method,
			headers: headers,
			body: data,
			redirect: "follow",
		});

		const responseBody = await response.text();

		if (response.ok) {
			return JSON.parse(responseBody) as Promise<T>;
		} else {
			throw new HttpError(response.status);
		}
	}

	private async getCrumbHeaders(): Promise<HeadersInit> {
		try {
			const crumb = await this.doRequest<{
				crumbRequestField: string;
				crumb: string;
			}>("GET", "/crumbIssuer/api/json", undefined, undefined, false);

			const headersWithCrumb: HeadersInit = {
				...this.headers,
				[crumb.crumbRequestField]: crumb.crumb,
			};

			return headersWithCrumb;
		} catch (crumbErr) {
			throw new Error(
				`Failed to obtain Jenkins crumb for cancelling build: ${
					(crumbErr as Error).message
				}`
			);
		}
	}

	public async cancelBuild(build: JenkinsBuild): Promise<JenkinsBuild> {
		try {
			// Jenkins exposes a simple stop endpoint on the build URL
			const stopUrl = new URL("stop", build.url).toString();

			const response = await this.doPostRequest<{}>(stopUrl);

			console.debug("Cancel response: ", response);
		} catch (error) {
			console.debug("Cancel error", error);
			// if (error instanceof HttpError && error.status == 404) {
				// ignore as this seems to be an bug in the jenkins API
				// return true;
			// }

			// const msg = (error as Error)?.message ?? String(error);
			// throw new Error(`Failed to cancel build ${build.url}: ${msg}`);
		}

		try {
			const getUrl = new URL("api/json?pretty=true", build.url).toString();
			const updatedJob = await this.doGetRequest<JenkinsBuild>(getUrl);

			return updatedJob;
		} catch(error) {
			throw error;
		}
	}

	public async deleteBuild(build: JenkinsBuild): Promise<JenkinsBuild> {
		try {
			// Jenkins exposes a simple stop endpoint on the build URL
			const stopUrl = new URL("doDelete", build.url).toString();

			const response = await this.doPostRequest<{}>(stopUrl);

			console.debug("Cancel response: ", response);
		} catch (error) {
			console.debug("Delete error", error);
			// if (error instanceof HttpError && error.status == 404) {
				// ignore as this seems to be an bug in the jenkins API
				// return true;
			// }

			// const msg = (error as Error)?.message ?? String(error);
			// throw new Error(`Failed to cancel build ${build.url}: ${msg}`);
		}

		try {
			const getUrl = new URL("api/json?pretty=true", build.url).toString();
			const updatedJob = await this.doGetRequest<JenkinsBuild>(getUrl);

			return updatedJob;
		} catch(error) {
			throw error;
		}
	}

	/**
	 * Get all Jenkins items (projects, folders, jobs) as a hierarchical structure
	 * organized based on their URLs to represent the actual Jenkins hierarchy
	 */
	public async getAllItems(
		options: FetchOptions = {}
	): Promise<JenkinsItem[]> {
		const depth = options.depth ?? 2;
		// Request a deep structure to have enough information for building the hierarchy
		const tree =
			options.tree ??
			"jobs[name,url,fullName,displayName,fullDisplayName,description,_class,buildable,inQueue,healthReport,lastBuild[*],jobs[*,jobs[*]]]";

		const response = await this.doGetRequest<JenkinsRootResponse>(
			"/api/json",
			{
				depth: depth.toString(),
				tree,
			}
		);

		// Map the raw API response to typed Jenkins items and organize in a hierarchical structure
		const items = this.mapItems(response.jobs, options).filter(
			(item) =>
				(options.typeFilter?.length ?? 0) == 0 ||
				options.typeFilter?.includes(item.type)
		);

		return this.organizeItemsByUrl(items);
	}

	/**
	 * Organize items in a hierarchical structure based on their URLs
	 */
	private organizeItemsByUrl(items: JenkinsItem[]): JenkinsItem[] {
		// Create a map of item paths to their objects
		const itemMap = new Map<string, JenkinsItem>();
		const rootItems: JenkinsItem[] = [];

		// First pass: add all items to the map
		items.forEach((item) => {
			// Extract the path from the URL
			const url = new URL(item.url);
			const path = url.pathname
				.replace(/^\/+/, "") // Remove leading slashes
				.replace(/\/+$/, ""); // Remove trailing slashes

			// Store in map with path as key
			itemMap.set(path, item);
		});

		// Second pass: organize items into hierarchy
		itemMap.forEach((item, path) => {
			// Skip if this is a root item (no parent path)
			if (!path.includes("/")) {
				rootItems.push(item);
				return;
			}

			// Find the parent path
			const parentPath = path.substring(0, path.lastIndexOf("/"));

			// If we find a parent, add this item to its jobs array
			const parent = itemMap.get(parentPath);
			if (parent && this.isContainerItem(parent)) {
				// Initialize jobs array if it doesn't exist
				if (!("jobs" in parent)) {
					(parent as unknown as JenkinsFolder).jobs = [];
				}

				// Add item to parent's jobs array
				if (parent.type === "folder") {
					(parent as JenkinsFolder).jobs.push(item);
				} else if (parent.type === "multibranch" && this.isJob(item)) {
					(parent as JenkinsMultiBranchPipeline).jobs.push(item);
				} else if (
					parent.type === "organization-folder" &&
					this.isMultiBranchPipeline(item)
				) {
					(parent as JenkinsOrganizationFolder).jobs.push(item);
				}
			} else {
				// If no parent found, add to root items
				rootItems.push(item);
			}
		});

		return rootItems;
	}

	/**
	 * Check if an item can contain other items (folder-like)
	 */
	private isContainerItem(item: JenkinsItem): boolean {
		return (
			item.type === "folder" ||
			item.type === "organization-folder" ||
			item.type === "multibranch"
		);
	}

	/**
	 * Type guard for JenkinsJob
	 */
	private isJob(item: JenkinsItem): item is JenkinsJob {
		return (
			item.type === "workflow-job" ||
			item.type === "freestyle-project" ||
			item.type === "pipeline"
		);
	}

	/**
	 * Type guard for JenkinsMultiBranchPipeline
	 */
	private isMultiBranchPipeline(
		item: JenkinsItem
	): item is JenkinsMultiBranchPipeline {
		return item.type === "multibranch";
	}

	/**
	 * Get a specific Jenkins item by its path
	 */
	public async getItemByPath(
		path: string,
		options: FetchOptions = {}
	): Promise<JenkinsItem | null> {
		try {
			const depth = options.depth ?? 1;
			const itemPath = path.replace(/^\/+|\/+$/g, ""); // Remove leading/trailing slashes

			const response = await this.doGetRequest<JenkinsApiResponse>(
				`/job/${itemPath}/api/json`,
				{
					depth: depth.toString(),
				}
			);

			return this.mapItem(response, options);
		} catch (error) {
			const typedError = error as { message?: string };
			if (typedError.message?.includes("404")) {
				return null;
			}
			throw error;
		}
	}

	/**
	 * Get all builds for a specific job
	 */
	public async getBuilds(
		jobPath: string,
		limit: number = 10
	): Promise<JenkinsBuild[]> {
		const itemPath = jobPath.replace(/^\/+|\/+$/g, "");

		interface BuildsResponse {
			builds: Array<{
				id: string;
				number: number;
				url: string;
				result?: string;
				building: boolean;
				timestamp: number;
				duration: number;
				estimatedDuration: number;
			}>;
		}

		const response = await this.doGetRequest<BuildsResponse>(
			`/job/${itemPath}/api/json`,
			{
				tree: `builds[id,number,url,result,building,timestamp,duration,estimatedDuration]{0,${limit}}`,
			}
		);

		return response.builds.map((build) => ({
			id: build.id,
			number: build.number,
			url: build.url,
			result: build.result as JenkinsBuild["result"],
			building: build.building,
			timestamp: build.timestamp,
			duration: build.duration,
			estimatedDuration: build.estimatedDuration,
		}));
	}

	/**
	 * Helper method to determine Jenkins item type from _class property
	 */
	private getItemType(className: string): JenkinsItemType {
		if (className.includes("hudson.model.FreeStyleProject")) {
			return "freestyle-project";
		} else if (
			className.includes("org.jenkinsci.plugins.workflow.job.WorkflowJob")
		) {
			return "workflow-job";
		} else if (
			className.includes("com.cloudbees.hudson.plugins.folder.Folder") ||
			className.includes("jenkins.branch.OrganizationFolder")
		) {
			return "folder";
		} else if (
			className.includes(
				"org.jenkinsci.plugins.workflow.multibranch.WorkflowMultiBranchProject"
			)
		) {
			return "multibranch";
		} else if (className.includes("jenkins.branch.OrganizationFolder")) {
			return "organization-folder";
		} else if (className.includes("hudson.matrix.MatrixProject")) {
			return "matrix-project";
		} else {
			// Default to pipeline for any other workflow-related classes
			return "pipeline";
		}
	}

	/**
	 * Map API response to typed Jenkins items
	 */
	private mapItems(
		items: JenkinsApiResponse[],
		options: FetchOptions
	): JenkinsItem[] {
		if (!items) return [];

		return items
			.slice(0, options.maxItems)
			.map((item) => this.mapItem(item, options))
			.filter((item): item is JenkinsItem => item !== null);
	}

	/**
	 * Map a single API item to its typed representation
	 */
	private mapItem(
		item: JenkinsApiResponse,
		options: FetchOptions
	): JenkinsItem | null {
		if (!item) return null;

		const type = this.getItemType(item._class);
		const base: JenkinsItemBase = {
			_class: item._class,
			name: item.name,
			fullName: item.fullName || item.name,
			displayName: item.displayName || item.name,
			fullDisplayName: item.fullDisplayName || item.name,
			url: item.url,
			description: item.description || "",
			type,
		};

		switch (type) {
			case "folder":
			case "organization-folder":
				return {
					...base,
					type,
					jobs: this.mapItems(item.jobs || [], options),
				} as JenkinsFolder | JenkinsOrganizationFolder;

			case "multibranch":
				return {
					...base,
					type,
					jobs: this.mapItems(item.jobs || [], options),
				} as JenkinsMultiBranchPipeline;

			case "matrix-project":
				return {
					...base,
					type,
					axes:
						item.axes?.map((axis) => ({
							name: axis.name,
							values: axis.values || [],
						})) || [],
				} as JenkinsMatrixProject;

			default:
				// Handle regular jobs (freestyle, pipeline, workflow)
				const job: JenkinsJob = {
					...base,
					type: type as JenkinsJob["type"],
					buildable: item.buildable || false,
					inQueue: item.inQueue || false,
					healthReport: item.healthReport || [],
					builds: [],
				};

				// Add last build if requested and available
				if (options.fetchBuilds && item.lastBuild) {
					job.lastBuild = {
						id: item.lastBuild.id,
						number: item.lastBuild.number,
						url: item.lastBuild.url,
						result: item.lastBuild.result as JenkinsBuild["result"],
						building: item.lastBuild.building || false,
						timestamp: item.lastBuild.timestamp,
						duration: item.lastBuild.duration,
						estimatedDuration: item.lastBuild.estimatedDuration,
					};
				}

				return job;
		}
	}

	/**
	 * Get all nested projects, folders and configurations as a flat list
	 */
	public async getAllItemsFlat(
		options: FetchOptions = {}
	): Promise<JenkinsItem[]> {
		const hierarchicalItems = await this.getAllItems(options);
		return this.flattenItems(hierarchicalItems);
	}

	/**
	 * Helper to flatten the hierarchical structure into a flat list
	 */
	private flattenItems(items: JenkinsItem[]): JenkinsItem[] {
		return items.reduce<JenkinsItem[]>((acc, item) => {
			acc.push(item);

			// Recursively add children if this is a folder-like item
			if ("jobs" in item && Array.isArray(item.jobs)) {
				acc.push(...this.flattenItems(item.jobs));
			}

			return acc;
		}, []);
	}

	/**
	 * Create folder in Jenkins
	 */
	public async createFolder(
		folderName: string,
		parentPath: string = ""
	): Promise<JenkinsFolder> {
		const path = parentPath ? `${parentPath}/createItem` : "createItem";

		const formData = new FormData();
		formData.append("name", folderName);
		formData.append("mode", "com.cloudbees.hudson.plugins.folder.Folder");

		const url = new URL(path, this.credentials.baseUrl);
		url.searchParams.append("name", folderName);

		const response = await fetch(url.toString(), {
			method: "POST",
			headers: this.headers,
			body: formData,
		});

		if (!response.ok) {
			throw new Error(
				`Failed to create folder: ${response.status} ${response.statusText}`
			);
		}

		// Return the newly created folder
		const folder = await this.getItemByPath(
			parentPath ? `${parentPath}/${folderName}` : folderName
		);

		if (!folder || folder.type !== "folder") {
			throw new Error(
				"Created folder could not be retrieved or is not a folder"
			);
		}

		return folder as JenkinsFolder;
	}

	/**
	 * Get the full hierarchy as a tree structure for visualization
	 */
	public async getHierarchyTree(): Promise<TreeNode[]> {
		const items = await this.getAllItems({ depth: 5 });
		return this.transformToTree(items);
	}

	public async getJenkinsWorkflowJob(fullName: string): Promise<JenkinsJob> {
		try {
			const path =
				"/job/" +
				fullName.split("/").map(encodeURIComponent).join("/job/");

			const res = await this.doGetRequest<JenkinsJob>(
				`${path}/api/json`,
				{
					depth: "2",
				}
			);

			return res;
		} catch (error) {
			const msg = (error as Error)?.message;

			throw new Error(`Failed to load job ${fullName}: ${msg}`);
		}
	}

	/**
	 * Transform the hierarchical structure to a more visualization-friendly format
	 */
	private transformToTree(items: JenkinsItem[]): TreeNode[] {
		return items.map((item) => {
			const node: TreeNode = {
				id: item.name,
				name: item.displayName,
				type: item.type,
				url: item.url,
			};

			if ("jobs" in item && item.jobs && item.jobs.length > 0) {
				node.children = this.transformToTree(item.jobs);
			}

			return node;
		});
	}
}
