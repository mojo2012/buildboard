import { ConfigParseError } from "#app/exceptions/ConfigParseError.ts";
import type { ParsedConfig } from "#app/types/config/ParsedConfig.ts";



const DECLARATION_PATTERN = /^\s*<\?xml[^?]*\?>\s*/;

export function parseConfigXml(xml: string): ParsedConfig {
	// Jenkins writes XML 1.1 declarations, which browsers' XML parsers don't accept.
	// The declaration is stripped for parsing and restored on serialization.
	const declaration = xml.match(DECLARATION_PATTERN)?.[0].trim() ?? "";
	const body = xml.replace(DECLARATION_PATTERN, "");

	const doc = new DOMParser().parseFromString(body, "application/xml");
	const parserError = doc.getElementsByTagName("parsererror")[0];

	if (parserError) {
		throw new ConfigParseError(parserError.textContent?.trim() || "Invalid XML");
	}

	return { doc, declaration };
}

export function serializeConfigXml(config: ParsedConfig): string {
	const body = new XMLSerializer().serializeToString(config.doc);

	return config.declaration ? `${config.declaration}\n${body}` : body;
}

/**
 * Parses the XML, lets `modify` change the root element and returns the serialized result.
 */
export function modifyConfigXml(xml: string, modify: (root: Element) => void): string {
	const config = parseConfigXml(xml);
	modify(config.doc.documentElement);

	return serializeConfigXml(config);
}

/**
 * Repository clone URLs linked in a project config, in document order, deduplicated.
 * Covers plain Git branch sources (<remote>) and Git SCM remotes
 * (<hudson.plugins.git.UserRemoteConfig><url>), sources that store a clone URL in
 * <repositoryUrl>/<gitUrl>/<url>, and hosted sources (GitHub/Bitbucket/GitLab/Gitea)
 * that only store server + owner + repository name, which is composed into a URL.
 * Unrelated URLs (webhooks, server/API endpoints, links) are not collected.
 */
export function repositoryUrlsFromConfig(xml: string): string[] {
	let doc: Document;
	try {
		doc = parseConfigXml(xml).doc;
	} catch {
		return [];
	}
	const urls: string[] = [];
	const add = (url: string | undefined) => {
		const trimmed = url?.trim();
		if (trimmed && !urls.includes(trimmed)) urls.push(trimmed);
	};

	// Direct clone URLs
	for (const element of Array.from(doc.getElementsByTagName("*"))) {
		if (element.children.length > 0) continue;
		const tag = element.tagName;
		if (tag === "serverUrl" || tag === "apiUri" || tag === "serverName") continue;
		const url = element.textContent?.trim() ?? "";
		if (!isCloneUrl(url)) continue;
		const named = ["remote", "repository", "repositoryUrl", "gitUrl", "cloneUrl"].includes(tag);
		if (named || (tag === "url" && hasAncestor(element, isSourceOrScm)) || hasAncestor(element, isSourceOrScm)) {
			add(url);
		}
	}

	// Hosted branch sources: server + owner + repository name, no clone URL stored
	for (const source of Array.from(doc.getElementsByTagName("*"))) {
		if (!isBranchSource(source)) continue;
		add(composedRepositoryUrl(source));
	}
	return urls;
}

/** Clone URL: SSH syntax, or http(s) with at least owner/repository in the path */
function isCloneUrl(url: string): boolean {
	if (/^(git@|ssh:\/\/|git:\/\/)/.test(url)) return url.includes("/") || url.includes(":");
	return /^https?:\/\/[^/\s]+\/[^/\s]+\/[^/\s]+/.test(url);
}

function isSourceOrScm(element: Element): boolean {
	const tag = element.tagName;
	return (
		tag === "sources" ||
		tag === "scm" ||
		tag.endsWith("BranchSource") ||
		tag.endsWith("SCMSource") ||
		tag.endsWith("UserRemoteConfig") ||
		tag.endsWith("GitSCM")
	);
}

function hasAncestor(element: Element, matches: (ancestor: Element) => boolean): boolean {
	for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
		if (matches(ancestor)) return true;
	}
	return false;
}

function isBranchSource(element: Element): boolean {
	return element.tagName.endsWith("SCMSource") ||
		(element.tagName === "source" && element.parentElement?.tagName.endsWith("BranchSource") === true);
}

function childText(element: Element, ...tags: string[]): string | undefined {
	for (const tag of tags) {
		const text = findChild(element, tag)?.textContent?.trim();
		if (text) return text;
	}
	return undefined;
}

/**
 * Web/clone URL of a hosted branch source from its fields, e.g. Bitbucket
 * (serverUrl + repoOwner + repository), GitHub (apiUri + repoOwner + repository),
 * GitLab (serverUrl + projectPath), Bitbucket Server (serverUrl + projectKey +
 * repositorySlug). Undefined if the fields do not identify a repository.
 */
function composedRepositoryUrl(source: Element): string | undefined {
	const kind = `${source.tagName} ${source.getAttribute("class") ?? ""}`.toLowerCase();
	const repository = childText(source, "repository", "repositorySlug", "projectPath", "project");
	const owner = childText(source, "repoOwner", "owner", "projectOwner", "group");
	const projectKey = childText(source, "projectKey");
	const server = childText(source, "serverUrl")?.replace(/\/+$/, "");
	if (!repository || isCloneUrl(repository)) return undefined;

	// Bitbucket Server: web URL is <server>/projects/<key>/repos/<slug>
	if (server && projectKey) return `${server}/projects/${projectKey}/repos/${repository}`;
	// GitLab project path already contains the group(s)
	if (repository.includes("/") && (kind.includes("gitlab") || childText(source, "projectPath"))) {
		return `${server ?? "https://gitlab.com"}/${repository}`;
	}
	if (!owner) return undefined;
	if (server) return `${server}/${owner}/${repository}`;
	if (kind.includes("github")) {
		const apiUri = childText(source, "apiUri")?.replace(/\/+$/, "");
		// https://api.github.com -> github.com, https://host/api/v3 -> https://host
		const host = !apiUri || apiUri.includes("api.github.com")
			? "https://github.com"
			: apiUri.replace(/\/api\/v3$/, "").replace(/\/\/api\./, "//");
		return `${host}/${owner}/${repository}`;
	}
	if (kind.includes("bitbucket")) return `https://bitbucket.org/${owner}/${repository}`;
	if (kind.includes("gitlab")) return `https://gitlab.com/${owner}/${repository}`;
	return undefined;
}

function childElements(parent: Element): Element[] {
	return Array.from(parent.children);
}

/** Finds the first direct child whose tag name matches (string) or satisfies (predicate) */
export function findChild(parent: Element, name: string | ((tagName: string) => boolean)): Element | null {
	const matches = typeof name === "string" ? (tag: string) => tag === name : name;

	return childElements(parent).find((el) => matches(el.tagName)) ?? null;
}

export function findElement(root: Element, path: string): Element | null {
	let current: Element | null = root;

	for (const name of splitPath(path)) {
		current = current ? findChild(current, name) : null;
	}

	return current;
}

/** Like findElement, but creates missing elements along the path */
export function ensureElement(root: Element, path: string): Element {
	let current = root;

	for (const name of splitPath(path)) {
		current = findChild(current, name) ?? appendIndented(current, current.ownerDocument.createElement(name));
	}

	return current;
}

export function getText(root: Element, path: string): string | undefined {
	return findElement(root, path)?.textContent ?? undefined;
}

export function setText(root: Element, path: string, value: string): void {
	ensureElement(root, path).textContent = value;
}

export function removeElement(root: Element, path: string): void {
	const el = findElement(root, path);
	if (el) removeIndented(el);
}

/**
 * Appends a child and keeps the indentation style of the surrounding document.
 */
export function appendIndented(parent: Element, child: Element): Element {
	const doc = parent.ownerDocument;
	const parentIndent = indentationOf(parent);
	const childIndent = parentIndent + "  ";
	const last = parent.lastChild;

	if (last?.nodeType === Node.TEXT_NODE && !last.textContent?.trim()) {
		// Parent already has children: reuse the closing whitespace for the new child
		parent.insertBefore(doc.createTextNode("\n" + childIndent), last);
		parent.insertBefore(child, last);
	} else if (parent.childNodes.length === 0) {
		parent.appendChild(doc.createTextNode("\n" + childIndent));
		parent.appendChild(child);
		parent.appendChild(doc.createTextNode("\n" + parentIndent));
	} else {
		parent.appendChild(child);
	}

	return child;
}

function removeIndented(el: Element): void {
	const prev = el.previousSibling;
	if (prev?.nodeType === Node.TEXT_NODE && !prev.textContent?.trim()) {
		prev.remove();
	}
	el.remove();
}

function indentationOf(el: Element): string {
	const prev = el.previousSibling;
	if (prev?.nodeType === Node.TEXT_NODE) {
		const match = prev.textContent?.match(/\n([ \t]*)$/);
		if (match) return match[1];
	}
	return "";
}

function splitPath(path: string): string[] {
	return path.split("/").filter(Boolean);
}
