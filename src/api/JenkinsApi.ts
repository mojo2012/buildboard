/**
 * Client for the Jenkins REST API: items, builds, console logs, inputs, configuration,
 * multibranch scans, activity (executors and queue) and creating items.
 */

import { HttpError } from "#app/exceptions/HttpError.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { isContainerType, itemTypeOf } from "#app/api/itemTypes.ts";
import { decodeName, displayPath, fullNameFromUrl } from "#app/utils/itemNames.ts";
import type { ConsoleOutputChunk } from "#app/types/api/ConsoleOutputChunk.ts";
import type { JenkinsBranchScanResult } from "#app/types/api/JenkinsBranchScanResult.ts";
import type { JenkinsBranchSummary } from "#app/types/api/JenkinsBranchSummary.ts";
import type { JenkinsBranding } from "#app/types/api/JenkinsBranding.ts";
import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";
import type { JenkinsBuildDetails } from "#app/types/api/JenkinsBuildDetails.ts";
import type { JenkinsConnection } from "#app/types/api/JenkinsConnection.ts";
import type { JenkinsCredential } from "#app/types/api/JenkinsCredential.ts";
import type { JenkinsItem } from "#app/types/api/JenkinsItem.ts";
import type { JenkinsItemBase } from "#app/types/api/JenkinsItemBase.ts";
import type { JenkinsJob } from "#app/types/api/JenkinsJob.ts";
import type { JenkinsParameterDefinition } from "#app/types/api/JenkinsParameterDefinition.ts";
import type { JenkinsParameterValues } from "#app/types/api/JenkinsParameterValues.ts";
import type { JenkinsPendingInput } from "#app/types/api/JenkinsPendingInput.ts";
import type { JenkinsQueuedItem } from "#app/types/api/JenkinsQueuedItem.ts";
import type { JenkinsRunningItem } from "#app/types/api/JenkinsRunningItem.ts";
import type { JenkinsScanStatus } from "#app/types/api/JenkinsScanStatus.ts";
import type { JenkinsStageTiming } from "#app/types/api/JenkinsStageTiming.ts";
import type { JenkinsUser } from "#app/types/api/JenkinsUser.ts";


/** Item fields loaded for every level of the navigation tree */
const TREE_ITEM_FIELDS = "_class,name,fullName,displayName,fullDisplayName,url,description,color,buildable";
/** Levels of the navigation tree, e.g. folder › multibranch project › branch (one spare level) */
const TREE_DEPTH = 4;

/** Build fields of build lists (state, timing, who started it, input) */
const BUILD_FIELDS =
	"_class,id,number,url,result,building,timestamp,duration,estimatedDuration,actions[causes[shortDescription,userId,userName],waitingForInput]";

/** Raw item as returned by the API (only the fields requested above) */
interface RawItem {
	_class: string;
	name: string;
	fullName?: string;
	displayName?: string;
	fullDisplayName?: string;
	url: string;
	description?: string;
	color?: string;
	buildable?: boolean;
	jobs?: RawItem[];
}

/** Request body: JSON, form fields (application/x-www-form-urlencoded) or XML */
type RequestBody =
	| { json: unknown }
	| { form: Record<string, string> | URLSearchParams }
	| { xml: string };

interface RequestOptions {
	params?: Record<string, string>;
	body?: RequestBody;
}

export class JenkinsApi {
	private readonly baseUrl: string;
	/** Path of Jenkins' root in absolute Jenkins URLs (e.g. build.url), see toApiPath */
	private readonly jenkinsRootPath: string;
	private readonly headers: Record<string, string>;
	/** Crumb (CSRF protection) for POST requests; fetched once and reused */
	private crumb: Promise<Record<string, string>> | null = null;

	public constructor(connection: JenkinsConnection) {
		this.baseUrl = connection.baseUrl;
		this.jenkinsRootPath = connection.jenkinsRootPath ?? new URL(connection.baseUrl).pathname;
		this.headers = {
			...(connection.username && { Authorization: `Basic ${btoa(`${connection.username}:${connection.apiToken ?? ""}`)}` }),
			Accept: "application/json",
			// Messages and type names (e.g. of credentials) in English, like the UI
			"Accept-Language": "en",
		};
	}

	/* ----- Requests ----- */

	private async get(path: string, params: Record<string, string> = {}): Promise<Response> {
		return this.request("GET", path, { params });
	}

	private async getJson<T>(path: string, params: Record<string, string> = {}): Promise<T> {
		return (await this.get(path, params)).json();
	}

	/**
	 * POST with crumb. Jenkins answers actions (stop, delete, submit input, ...) with a redirect
	 * to an HTML page; that redirect means success. It isn't followed: its Location lacks the
	 * proxy prefix (it would end in a 404) and the page isn't needed anyway.
	 */
	private async post(path: string, options: RequestOptions = {}): Promise<Response> {
		try {
			return await this.request("POST", path, options, await this.getCrumb());
		} catch (error) {
			// The crumb may have expired: fetch a new one and try once more
			if (error instanceof HttpError && error.status === 403 && this.crumb) {
				this.crumb = null;
				return this.request("POST", path, options, await this.getCrumb());
			}
			throw error;
		}
	}

	private getCrumb(): Promise<Record<string, string>> {
		this.crumb ??= this.getJson<{ crumbRequestField: string; crumb: string }>("/crumbIssuer/api/json")
			.then((data) => ({ [data.crumbRequestField]: data.crumb }))
			.catch((error) => {
				this.crumb = null;
				throw new Error(`Failed to obtain a Jenkins crumb: ${errorMessage(error)}`);
			});
		return this.crumb;
	}

	private async request(
		method: "GET" | "POST",
		path: string,
		{ params = {}, body }: RequestOptions,
		extraHeaders: Record<string, string> = {}
	): Promise<Response> {
		const url = new URL("." + this.toApiPath(path), this.baseUrl);
		Object.entries(params).forEach(([key, value]) => url.searchParams.append(key, value));

		const headers = { ...this.headers, ...extraHeaders };
		let data: string | undefined;

		if (body && "json" in body) {
			data = JSON.stringify(body.json);
			headers["Content-Type"] = "application/json";
		} else if (body && "form" in body) {
			data = new URLSearchParams(body.form).toString();
			headers["Content-Type"] = "application/x-www-form-urlencoded";
		} else if (body && "xml" in body) {
			data = body.xml;
			headers["Content-Type"] = "application/xml; charset=utf-8";
		}

		const response = await fetch(url, {
			method,
			headers,
			body: data,
			redirect: method === "POST" ? "manual" : "follow",
		});

		if (response.ok || response.type === "opaqueredirect") return response;

		// Jenkins explains some errors in a header (e.g. invalid names when creating items)
		throw new HttpError(response.status, response.headers.get("X-Error") ?? undefined);
	}

	/**
	 * Absolute Jenkins URLs (e.g. build.url) are made relative to Jenkins' root, so they are
	 * called through the configured base URL (e.g. the proxy). Paths are returned unchanged.
	 */
	private toApiPath(path: string): string {
		if (!/^https?:\/\//.test(path)) return path;
		const url = new URL(path);
		const pathname = url.pathname.startsWith(this.jenkinsRootPath) ? "/" + url.pathname.slice(this.jenkinsRootPath.length) : url.pathname;
		return pathname + url.search;
	}

	/** URL of a path on Jenkins (as Jenkins writes it, e.g. "/jenkins/static/x.svg") through the base URL */
	private jenkinsPathUrl(path: string): string {
		const absolute = new URL(path, new URL(this.jenkinsRootPath, window.location.origin)).toString();
		return new URL("." + this.toApiPath(absolute), this.baseUrl).toString();
	}

	/** Converts a full name ("a/b/c") into a job path ("/job/a/job/b/job/c") */
	private jobPath(fullName: string): string {
		return "/job/" + fullName.split("/").map(encodeURIComponent).join("/job/");
	}

	/** Path of a folder that can contain items; the Jenkins root for "" */
	private containerPath(parentFullName: string): string {
		return parentFullName ? this.jobPath(parentFullName) : "";
	}

	/** Jenkins' URL as configured in Jenkins, e.g. for links that go to Jenkins itself (not through a proxy) */
	public async getRootUrl(): Promise<string> {
		return (await this.getJson<{ url: string }>("/api/json", { tree: "url" })).url;
	}

	/* ----- Branding ----- */

	/**
	 * Logo, name and title as Jenkins shows them in its page header. Jenkins has no API for
	 * them (they can be customized, e.g. with the Customizable Header plugin), so they are read
	 * from a small Jenkins page. An inline SVG logo is returned as data: URL, so it is shown
	 * as an image (no scripts or styles of it can run).
	 */
	public async getBranding(): Promise<JenkinsBranding> {
		const response = await this.request("GET", "/api/", {}, { Accept: "text/html" });
		const page = new DOMParser().parseFromString(await response.text(), "text/html");

		const colors = await this.getHeaderColors(page);

		const link = page.querySelector(".app-jenkins-logo, #jenkins-home-link");
		if (!link) return { name: "Jenkins", ...colors };

		const logo = link.querySelector("svg, img");
		let logoUrl: string | undefined;
		if (logo?.tagName.toLowerCase() === "svg") {
			logo.setAttribute("xmlns", "http://www.w3.org/2000/svg");
			// Parts drawn in "currentColor" take the header's text color, as in Jenkins
			if (colors.headerColor) logo.setAttribute("color", colors.headerColor);
			logoUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(logo.outerHTML)}`;
		} else if (logo?.getAttribute("src")) {
			const src = logo.getAttribute("src")!;
			// Paths on Jenkins (e.g. "/static/.../jenkins.svg") are loaded through the base URL (e.g. the proxy)
			logoUrl = /^(https?|data):/.test(src) ? src : this.jenkinsPathUrl(src);
		}

		// The name without the logo's own texts (e.g. an SVG <title>)
		link.querySelectorAll("svg, img").forEach((element) => element.remove());
		const name = link.textContent?.replace(/\s+/g, " ").trim() || "Jenkins";
		const title = page.querySelector(".custom-header__title")?.textContent?.trim() || undefined;

		return { logoUrl, name, title, ...colors };
	}

	/**
	 * Header colors of a Jenkins theme, from the stylesheets of a Jenkins page: the variables
	 * --header-background and --header-color (set e.g. by the Customizable Header plugin in its
	 * theme.css). Only stylesheets of Jenkins itself are read; values that aren't colors are ignored.
	 */
	private async getHeaderColors(page: Document): Promise<Pick<JenkinsBranding, "headerBackground" | "headerColor">> {
		const sheets = [...page.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
			.map((link) => link.getAttribute("href") ?? "")
			.filter((href) => /theme\.css(\?|$)/.test(href) && !/^(https?:)?\/\//.test(href));

		const colors: Pick<JenkinsBranding, "headerBackground" | "headerColor"> = {};
		const colorOf = (css: string, variable: string) => {
			const value = css.match(new RegExp(`--${variable}:\\s*([^;}]+)`))?.[1].trim();
			return value && CSS.supports("color", value) ? value : undefined;
		};

		for (const href of sheets) {
			try {
				// The href is a path as Jenkins writes it (incl. its context path)
				const url = new URL(href, new URL(this.jenkinsRootPath, window.location.origin)).toString();
				const css = await (await this.request("GET", url, {}, { Accept: "text/css" })).text();
				colors.headerBackground ??= colorOf(css, "header-background");
				colors.headerColor ??= colorOf(css, "header-color");
			} catch {
				// Without the theme the app's own colors stay
			}
		}
		return colors;
	}

	/* ----- Items ----- */

	/** All folders, projects and jobs as a tree (children in "jobs") */
	public async getAllItems(): Promise<JenkinsItem[]> {
		let tree = TREE_ITEM_FIELDS;
		for (let level = 1; level < TREE_DEPTH; level++) tree = `${TREE_ITEM_FIELDS},jobs[${tree}]`;

		const response = await this.getJson<{ jobs?: RawItem[] }>("/api/json", { tree: `jobs[${tree}]` });
		return (response.jobs ?? []).map((item) => this.mapItem(item));
	}

	private mapItem(item: RawItem): JenkinsItem {
		const base = this.mapItemBase(item);

		if (isContainerType(base.type)) {
			return { ...base, type: base.type as JenkinsItem["type"], jobs: (item.jobs ?? []).map((child) => this.mapItem(child)) } as JenkinsItem;
		}

		return { ...base, type: base.type as JenkinsJob["type"], color: item.color, buildable: item.buildable ?? false };
	}

	private mapItemBase(item: RawItem): JenkinsItemBase {
		return {
			_class: item._class,
			name: item.name,
			fullName: item.fullName || item.name,
			displayName: item.displayName || item.name,
			fullDisplayName: item.fullDisplayName || item.name,
			url: item.url,
			description: item.description || "",
			type: itemTypeOf(item._class),
		};
	}

	/** Basic information (name, type, url) of any item by its full name, e.g. "Build/ef-forecasting" */
	public async getItemInfo(fullName: string): Promise<JenkinsItemBase> {
		const response = await this.getJson<RawItem>(`${this.jobPath(fullName)}/api/json`, {
			tree: "_class,name,fullName,displayName,fullDisplayName,url,description",
		});
		return this.mapItemBase(response);
	}

	/** A job (without builds, see getBuildPage) */
	public async getJob(fullName: string): Promise<JenkinsJob> {
		const response = await this.getJson<RawItem>(`${this.jobPath(fullName)}/api/json`, { tree: TREE_ITEM_FIELDS });
		return this.mapItem(response) as JenkinsJob;
	}

	/**
	 * Repository and server URLs used by existing items, from the plugin's own endpoint
	 * below the app path ("<jenkins>/ui/api/repositories", one request). Plugin mode only:
	 * the endpoint does not exist in dev/standalone mode, callers fall back there instead.
	 */
	public async getRepositorySuggestions(): Promise<{ repositories: string[]; servers: string[] }> {
		const response = await fetch(new URL("ui/api/repositories", this.baseUrl), { credentials: "same-origin" });
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		const data = await response.json() as string[] | { repositories?: string[]; servers?: string[] };
		// Older plugins returned a plain array of repository URLs
		return Array.isArray(data)
			? { repositories: data, servers: [] }
			: { repositories: data.repositories ?? [], servers: data.servers ?? [] };
	}

	/** Reads the complete configuration (config.xml) of an item */
	public async getItemConfig(fullName: string): Promise<string> {
		return (await this.get(`${this.jobPath(fullName)}/config.xml`)).text();
	}

	/**
	 * Replaces the complete configuration (config.xml) of an item.
	 * Jenkins validates the XML and rejects it with an HTTP error if it can't be loaded.
	 */
	public async updateItemConfig(fullName: string, xml: string): Promise<void> {
		await this.post(`${this.jobPath(fullName)}/config.xml`, { body: { xml } });
	}

	/**
	 * Validates a name for a new item in a folder (allowed characters, not taken yet).
	 * Returns Jenkins' error message, or null if the name is fine.
	 */
	public async checkItemName(parentFullName: string, name: string): Promise<string | null> {
		const response = await this.get(`${this.containerPath(parentFullName)}/checkJobName`, { value: name });
		return formValidationError(await response.text());
	}

	/**
	 * Checks whether Jenkins can access a Git repository with the given credentials
	 * (runs "git ls-remote" on the Jenkins server, nothing is changed).
	 * Returns Jenkins' error message, or null if the repository is reachable.
	 */
	public async checkGitRepository(url: string, credentialsId: string): Promise<string | null> {
		const response = await this.post("/descriptorByName/hudson.plugins.git.UserRemoteConfig/checkUrl", {
			body: { form: { value: url, credentialsId } },
		});
		return formValidationError(await response.text());
	}

	/**
	 * Classes of the item types Jenkins can create, as its "New Item" page offers them; types of
	 * plugins that aren't installed are missing. Undefined if Jenkins doesn't tell.
	 */
	public async getCreatableItemClasses(): Promise<Set<string> | undefined> {
		try {
			const { primaryView } = await this.getJson<{ primaryView?: { url?: string } }>("/api/json", { tree: "primaryView[url]" });
			if (!primaryView?.url) return undefined;

			const { categories } = await this.getJson<{ categories?: Array<{ items?: Array<{ class?: string }> }> }>(
				new URL("itemCategories", primaryView.url).toString(),
				{ depth: "3" }
			);
			const classes = new Set((categories ?? []).flatMap((c) => c.items ?? []).flatMap((i) => (i.class ? [i.class] : [])));
			return classes.size > 0 ? classes : undefined;
		} catch {
			return undefined;
		}
	}

	/** Whether the Git plugin is installed (its URL check exists); true if that can't be told */
	public async isGitPluginInstalled(): Promise<boolean> {
		try {
			// An empty URL only gets "Please enter Git repository", nothing is run
			await this.checkGitRepository("", "");
			return true;
		} catch (error) {
			return !(error instanceof HttpError && error.status === 404);
		}
	}

	/** Credentials of the global store that can be used to access repositories */
	public async getCredentials(): Promise<JenkinsCredential[]> {
		const data = await this.getJson<{ credentials?: JenkinsCredential[] }>("/credentials/store/system/domain/_/api/json", {
			tree: "credentials[id,displayName,typeName]",
		});
		return data.credentials ?? [];
	}

	/**
	 * Creates a new item (project, pipeline, folder, ...) from a config.xml.
	 * Returns the full name of the created item.
	 */
	public async createItem(parentFullName: string, name: string, configXml: string): Promise<string> {
		await this.post(`${this.containerPath(parentFullName)}/createItem`, { params: { name }, body: { xml: configXml } });
		return parentFullName ? `${parentFullName}/${name}` : name;
	}

	/* ----- User ----- */

	/** The user the app is connected as */
	public async getCurrentUser(): Promise<JenkinsUser> {
		const data = await this.getJson<{
			id: string;
			fullName: string;
			description: string | null;
			absoluteUrl: string;
			property?: { address?: string }[];
		}>("/me/api/json", { tree: "id,fullName,description,absoluteUrl,property[address]" });

		return {
			id: data.id,
			fullName: data.fullName || data.id,
			description: data.description || undefined,
			// The e-mail address is a user property (Mailer plugin)
			email: data.property?.find((property) => property.address)?.address,
			url: data.absoluteUrl,
		};
	}

	/* ----- Builds ----- */

	/**
	 * Loads one page of builds of a job, newest first.
	 * Uses "allBuilds" because Jenkins caps "builds" at 100 entries. Counting all builds is
	 * comparatively expensive (Jenkins loads every build record), so it can be skipped.
	 */
	public async getBuildPage(
		fullName: string,
		page: number,
		pageSize: number,
		options: { withTotal?: boolean } = {}
	): Promise<{ builds: JenkinsBuild[]; total?: number }> {
		const path = `${this.jobPath(fullName)}/api/json`;
		const start = (page - 1) * pageSize;

		const [pageResponse, countResponse] = await Promise.all([
			this.getJson<{ allBuilds?: JenkinsBuild[] }>(path, { tree: `allBuilds[${BUILD_FIELDS}]{${start},${start + pageSize}}` }),
			options.withTotal === false
				? undefined
				: this.getJson<{ allBuilds?: Array<{ number: number }> }>(path, { tree: "allBuilds[number]" }),
		]);

		return {
			builds: pageResponse.allBuilds ?? [],
			total: countResponse ? countResponse.allBuilds?.length ?? 0 : undefined,
		};
	}

	/**
	 * The newest builds of all jobs in all folders, newest first.
	 * One request: the newest perJob builds of every job, merged and cut to limit.
	 * (A job with more than perJob builds among the newest may miss some; fine for an overview.)
	 */
	public async getRecentBuilds(limit: number, perJob = 10): Promise<JenkinsBuild[]> {
		const level = `builds[${BUILD_FIELDS}]{0,${perJob}}`;
		let tree = level;
		for (let depth = 1; depth < TREE_DEPTH; depth++) tree = `${level},jobs[${tree}]`;

		type RawJob = { builds?: JenkinsBuild[]; jobs?: RawJob[] };
		const response = await this.getJson<RawJob>("/api/json", { tree: `jobs[${tree}]` });

		const builds: JenkinsBuild[] = [];
		const collect = (jobs: RawJob[] = []) =>
			jobs.forEach((job) => {
				builds.push(...(job.builds ?? []));
				collect(job.jobs);
			});
		collect(response.jobs);

		return builds.sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
	}

	/**
	 * Stops a running build. Without force Jenkins asks the build to stop, which lets a
	 * pipeline run its post steps. Pipelines that don't react can be stopped harder:
	 * "terminate" aborts the running steps, "kill" ends the build without any cleanup
	 * (only after terminate). Freestyle builds only support the normal stop.
	 */
	public async cancelBuild(build: JenkinsBuild, force?: "terminate" | "kill"): Promise<void> {
		const action = force === "terminate" ? "term" : force === "kill" ? "kill" : "stop";
		await this.post(new URL(action, build.url).toString());
	}

	/** Deletes a build */
	public async deleteBuild(build: JenkinsBuild): Promise<void> {
		await this.post(new URL("doDelete", build.url).toString());
	}

	/**
	 * Everything that is currently running (builds and scans) or waiting in the queue.
	 */
	public async getActivity(): Promise<{ running: JenkinsRunningItem[]; queued: JenkinsQueuedItem[] }> {
		interface Executable {
			_class: string;
			url?: string;
			fullDisplayName?: string;
			displayName?: string;
			number?: number;
			timestamp?: number;
			estimatedDuration?: number;
		}
		interface Executor {
			progress?: number;
			currentExecutable?: Executable | null;
		}
		interface ComputerResponse {
			computer: Array<{ executors?: Executor[]; oneOffExecutors?: Executor[] }>;
		}
		const executable = "currentExecutable[_class,url,fullDisplayName,displayName,number,timestamp,estimatedDuration]";
		const [computers, queue] = await Promise.all([
			this.getJson<ComputerResponse>("/computer/api/json", {
				tree: `computer[executors[progress,${executable}],oneOffExecutors[progress,${executable}]]`,
			}),
			this.getQueue(),
		]);

		const running = new Map<string, JenkinsRunningItem>();

		for (const computer of computers.computer ?? []) {
			for (const executor of [...(computer.oneOffExecutors ?? []), ...(computer.executors ?? [])]) {
				const exe = executor.currentExecutable;
				if (!exe?.url || running.has(exe.url)) continue;

				const isScan = /BranchIndexing|OrganizationScan|FolderComputation/.test(exe._class);
				// Pipeline steps on agents show up as placeholders; their build is listed already
				const isBuild = !isScan && exe.number !== undefined && !exe._class.includes("PlaceholderExecutable");
				if (!isScan && !isBuild) continue;

				const jobFullName = fullNameFromUrl(exe.url);
				running.set(exe.url, {
					kind: isScan ? "scan" : "build",
					url: exe.url,
					jobFullName,
					displayName: exe.fullDisplayName || exe.displayName || displayPath(jobFullName, " » "),
					number: exe.number,
					timestamp: exe.timestamp,
					estimatedDuration: exe.estimatedDuration,
					progress: executor.progress ?? -1,
				});
			}
		}

		return {
			// Newest first
			running: [...running.values()].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0)),
			queued: queue,
		};
	}

	/** Builds of a job that wait in the queue, newest first */
	public async getQueuedBuilds(fullName: string): Promise<JenkinsQueuedItem[]> {
		const queue = await this.getQueue();
		return queue.filter((item) => item.jobFullName === fullName).sort((a, b) => b.inQueueSince - a.inQueueSince);
	}

	/** Removes a waiting build from the queue */
	public async cancelQueuedBuild(item: JenkinsQueuedItem): Promise<void> {
		await this.post("/queue/cancelItem", { params: { id: String(item.id) } });
	}

	/** Everything waiting in the queue */
	private async getQueue(): Promise<JenkinsQueuedItem[]> {
		interface QueueResponse {
			items: Array<{
				id: number;
				why?: string;
				inQueueSince: number;
				stuck?: boolean;
				task?: { _class?: string; name?: string; url?: string; fullDisplayName?: string };
			}>;
		}

		const queue = await this.getJson<QueueResponse>("/queue/api/json", {
			tree: "items[id,why,inQueueSince,stuck,task[_class,name,url,fullDisplayName]]",
		});

		return (queue.items ?? []).map((item) => {
			const url = item.task?.url ?? "";
			const jobFullName = url ? fullNameFromUrl(url) : item.task?.name ?? "";
			return {
				id: item.id,
				url,
				jobFullName,
				displayName: item.task?.fullDisplayName || displayPath(jobFullName, " » "),
				why: item.why,
				inQueueSince: item.inQueueSince,
				stuck: item.stuck ?? false,
			};
		});
	}

	/**
	 * Branches of a multibranch project with their last build.
	 */
	public async getBranches(projectFullName: string): Promise<JenkinsBranchSummary[]> {
		interface Response {
			jobs?: Array<{
				name: string;
				displayName?: string;
				fullName: string;
				url: string;
				color?: string;
				buildable?: boolean;
				property?: Array<{ _class: string }>;
				lastBuild?: JenkinsBuild | null;
			}>;
		}

		const build = "number,url,result,building,timestamp,duration,estimatedDuration,actions[causes[userName],waitingForInput]";
		const response = await this.getJson<Response>(`${this.jobPath(projectFullName)}/api/json`, {
			tree: `jobs[name,displayName,fullName,url,color,buildable,property[_class],lastBuild[${build}]]`,
		});

		return (response.jobs ?? []).map((job) => ({
			name: job.name,
			displayName: job.displayName || decodeName(job.name),
			fullName: job.fullName,
			url: job.url,
			color: job.color,
			buildable: job.buildable ?? false,
			hasParameters: (job.property ?? []).some((p) => p._class === "hudson.model.ParametersDefinitionProperty"),
			lastBuild: job.lastBuild ?? undefined,
		}));
	}

	/**
	 * Triggers a branch indexing ("Scan Multibranch Pipeline Now").
	 */
	public async scanMultibranchProject(projectFullName: string): Promise<void> {
		await this.post(`${this.jobPath(projectFullName)}/build`, { params: { delay: "0" } });
	}

	/**
	 * Status of the last/current branch indexing. Jenkins has no JSON API for it,
	 * so it is read from the indexing log: "X-More-Data" tells whether it is running,
	 * the log contains start time, duration, result and what was found per branch.
	 */
	public async getScanStatus(projectFullName: string): Promise<JenkinsScanStatus> {
		let response: Response;
		try {
			response = await this.get(`${this.jobPath(projectFullName)}/indexing/logText/progressiveText`, { start: "0" });
		} catch (error) {
			// Never scanned yet
			if (error instanceof HttpError && error.status === 404) return { running: false };
			throw error;
		}

		const log = await response.text();
		const running = response.headers.get("X-More-Data") === "true";
		const started = log.match(/^\[([^\]]+)\] Starting branch indexing/m)?.[1];
		const startedAt = started ? Date.parse(started) : NaN;

		return {
			running,
			result: running ? undefined : log.match(/^Finished: (\w+)/m)?.[1],
			startedAt: Number.isNaN(startedAt) ? undefined : startedAt,
			duration: log.match(/Indexing took (.+?)\s*$/m)?.[1],
			branches: running ? undefined : this.parseBranchScanResults(log),
		};
	}

	/**
	 * Per branch from the indexing log, e.g. "Changes detected: main (0d0d53f → a166dd9)",
	 * "No changes detected: develop (still at 1a2b3c4)", "Scheduled build for branch: main"
	 */
	private parseBranchScanResults(log: string): Record<string, JenkinsBranchScanResult> {
		const branches: Record<string, JenkinsBranchScanResult> = {};
		const branch = (name: string) => (branches[name] ??= { changed: false, buildScheduled: false });

		for (const line of log.split("\n")) {
			const detected = line.match(/^(No changes|Changes) detected: (.+?) \(/);
			if (detected) branch(detected[2]).changed = detected[1] === "Changes";

			const scheduled = line.match(/^Scheduled build for branch: (.+?)\s*$/);
			if (scheduled) Object.assign(branch(scheduled[1]), { changed: true, buildScheduled: true });
		}
		return branches;
	}

	/**
	 * Parameter definitions of a job ("This project is parameterized"). Empty if the job has none.
	 */
	public async getJobParameterDefinitions(fullName: string): Promise<JenkinsParameterDefinition[]> {
		interface Response {
			property?: Array<{
				parameterDefinitions?: Array<{
					type: string;
					name: string;
					description?: string;
					choices?: string[];
					defaultParameterValue?: { value?: string | boolean };
				}>;
			}>;
		}

		const response = await this.getJson<Response>(`${this.jobPath(fullName)}/api/json`, {
			tree: "property[parameterDefinitions[type,name,description,choices,defaultParameterValue[value]]]",
		});

		return (response.property ?? [])
			.flatMap((p) => p.parameterDefinitions ?? [])
			.map((d) => ({
				type: d.type,
				name: d.name,
				description: d.description || undefined,
				choices: d.choices,
				defaultValue: d.defaultParameterValue?.value,
			}));
	}

	/**
	 * Starts a new build. With parameters, "buildWithParameters" is used.
	 * The build is queued immediately (no quiet period).
	 */
	public async startBuild(fullName: string, parameters?: JenkinsParameterValues): Promise<void> {
		const hasParameters = parameters && Object.keys(parameters).length > 0;
		const form = new URLSearchParams({ delay: "0sec" });

		for (const [name, value] of Object.entries(parameters ?? {})) {
			form.append(name, String(value));
		}

		await this.post(`${this.jobPath(fullName)}/${hasParameters ? "buildWithParameters" : "build"}`, { body: { form } });
	}

	/**
	 * Start and duration of the stages of a pipeline build, in order of their start
	 * (empty for other job types or without the Pipeline Stage View plugin).
	 */
	public async getStageTimings(build: JenkinsBuild): Promise<JenkinsStageTiming[]> {
		let response: globalThis.Response;
		try {
			response = await this.get(new URL("wfapi/describe", build.url).toString());
		} catch (error) {
			if (error instanceof HttpError && error.status === 404) return [];
			throw error;
		}
		const { stages } = (await response.json()) as { stages?: JenkinsStageTiming[] };

		return (stages ?? []).map(({ name, status, startTimeMillis, durationMillis }) => ({
			name,
			status,
			startTimeMillis,
			durationMillis,
		}));
	}

	/**
	 * Input steps the build is currently waiting for (empty if none). Null if Jenkins can't list
	 * them: the Pipeline: REST API plugin isn't installed, or the build isn't a pipeline.
	 */
	public async getPendingInputs(build: JenkinsBuild): Promise<JenkinsPendingInput[] | null> {
		interface Response {
			id: string;
			message: string;
			proceedText: string;
			abortUrl: string;
			inputs?: Array<{
				type: string;
				name: string;
				description?: string;
				definition?: { defaultVal?: string | boolean; choices?: string[] };
			}>;
		}

		let response: globalThis.Response;
		try {
			response = await this.get(new URL("wfapi/pendingInputActions", build.url).toString());
		} catch (error) {
			// Only pipelines have input steps; other job types (e.g. freestyle) have no such endpoint
			if (error instanceof HttpError && error.status === 404) return null;
			throw error;
		}
		const inputs = (await response.json()) as Response[];

		return inputs.map((input) => ({
			id: input.id,
			message: input.message,
			proceedText: input.proceedText || "Proceed",
			inputUrl: input.abortUrl.replace(/abort$/, ""),
			parameters: (input.inputs ?? []).map((p) => ({
				type: p.type,
				name: p.name,
				description: p.description || undefined,
				defaultValue: p.definition?.defaultVal,
				choices: p.definition?.choices,
			})),
		}));
	}

	/**
	 * Submits an input step with the given values and lets the pipeline proceed.
	 */
	public async submitInput(input: JenkinsPendingInput, values: JenkinsParameterValues): Promise<void> {
		const json = {
			parameter: input.parameters.map((p) => ({ name: p.name, value: values[p.name] })),
		};
		const form = new URLSearchParams({ json: JSON.stringify(json), proceed: input.proceedText });

		await this.post(`${input.inputUrl}submit`, { body: { form } });
	}

	/**
	 * Aborts an input step, which aborts the build.
	 */
	public async abortInput(input: JenkinsPendingInput): Promise<void> {
		await this.post(`${input.inputUrl}abort`);
	}

	/**
	 * Loads the full details of a single build (causes, SCM revisions, changes, artifacts, ...).
	 */
	public async getBuildDetails(build: JenkinsBuild): Promise<JenkinsBuildDetails> {
		const url = new URL("api/json", build.url).toString();

		return this.getJson<JenkinsBuildDetails>(url);
	}

	/**
	 * Fetches the build console log progressively, starting at the given byte offset.
	 * The text is raw: with Jenkins' hidden console notes (ESC[8mha:////<base64>ESC[0m, e.g. the
	 * flow nodes of pipeline steps) and ANSI colors, see utils/consoleLog.ts.
	 */
	public async getBuildConsoleOutput(
		build: JenkinsBuild,
		start: number = 0
	): Promise<ConsoleOutputChunk> {
		const logUrl = new URL("logText/progressiveText", build.url).toString();
		const response = await this.get(logUrl, { start: start.toString() });
		const text = await response.text();
		const sizeHeader = response.headers.get("X-Text-Size");
		const size = sizeHeader ? parseInt(sizeHeader, 10) : start + text.length;
		const moreData = response.headers.get("X-More-Data") === "true";

		return { text, size, moreData };
	}

	/**
	 * Fetches the log of a single flow node (step) of a pipeline build, raw like the build log,
	 * from the given byte offset. Null if the node has no log (e.g. block starts of old builds).
	 * moreData is true while the step is still running.
	 */
	public async getFlowNodeLog(build: JenkinsBuild, nodeId: string, start: number = 0): Promise<ConsoleOutputChunk | null> {
		let response: Response;
		try {
			response = await this.get(new URL(`execution/node/${encodeURIComponent(nodeId)}/log/logText/progressiveText`, build.url).toString(), {
				start: start.toString(),
			});
		} catch (error) {
			if (error instanceof HttpError && error.status === 404) return null;
			throw error;
		}
		const text = await response.text();
		const sizeHeader = response.headers.get("X-Text-Size");
		return {
			text,
			size: sizeHeader ? parseInt(sizeHeader, 10) : start + text.length,
			moreData: response.headers.get("X-More-Data") === "true",
		};
	}

	/** URL of the build log as plain text file (consoleText), through the base URL/proxy */
	public buildConsoleTextUrl(build: JenkinsBuild): string {
		const textUrl = new URL("consoleText", build.url).toString();
		return new URL("." + this.toApiPath(textUrl), this.baseUrl).toString();
	}

	/**
	 * Streams the console log of a build: calls onData for every new chunk and keeps
	 * polling as long as Jenkins reports more data. Returns a function to stop polling.
	 */
	public streamBuildConsoleOutput(
		build: JenkinsBuild,
		onData: (chunk: string) => void,
		options: {
			intervalMs?: number;
			onDone?: () => void;
			onError?: (error: unknown) => void;
		} = {}
	): () => void {
		const { intervalMs = 2000, onDone, onError } = options;
		let start = 0;
		let stopped = false;
		let timer: ReturnType<typeof setTimeout> | undefined;

		const poll = async () => {
			if (stopped) return;

			try {
				const { text, size, moreData } = await this.getBuildConsoleOutput(build, start);

				if (stopped) return;
				if (text) onData(text);
				start = size;

				if (moreData) {
					timer = setTimeout(poll, intervalMs);
				} else {
					stopped = true;
					onDone?.();
				}
			} catch (error) {
				stopped = true;
				onError?.(error);
			}
		};

		poll();

		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	}
}

/**
 * Jenkins form validation answers with an HTML snippet: "<div/>" if fine,
 * otherwise e.g. <div class="error">A job already exists ...</div>. Returns the message text.
 */
function formValidationError(html: string): string | null {
	const doc = new DOMParser().parseFromString(html, "text/html");
	const element = doc.querySelector(".error");
	if (!element) return null;
	// Messages may contain <br> for multi-line command output
	element.querySelectorAll("br").forEach((br) => br.replaceWith("\n"));
	return element.textContent?.trim() || "Invalid value";
}
