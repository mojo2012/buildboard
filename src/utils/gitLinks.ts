import type { GitRepositoryLinks } from "#app/types/utils/GitRepositoryLinks.ts";

/**
 * Git repository URLs: parsing clone URLs (SSH or HTTPS), converting between them and
 * linking into the web UI of the hosting service.
 */

type HostKind = "bitbucket" | "github" | "gitlab";

interface Host {
	kind: HostKind;
	/** Host of the web UI and of HTTPS clone URLs */
	web: string;
	/** Host of SSH clone URLs */
	ssh: string;
}

const HOSTS: Host[] = [
	{ kind: "bitbucket", web: "bitbucket.org", ssh: "ssh.bitbucket.org" },
	{ kind: "github", web: "github.com", ssh: "github.com" },
	{ kind: "gitlab", web: "gitlab.com", ssh: "gitlab.com" },
];

/** Every host name a clone URL of a known service may use */
const HOST_BY_NAME = new Map<string, Host>(
	HOSTS.flatMap((host) => [
		[host.web, host],
		[host.ssh, host],
		[`altssh.${host.web}`, host],
		[`ssh.${host.web}`, host],
	])
);

/**
 * Parses git@ssh.bitbucket.org:team/repo.git, ssh://git@host:22/team/repo.git,
 * https://user@bitbucket.org/team/repo.git, ... into host and repository path ("team/repo").
 */
export function parseRemote(remoteUrl: string): { host: string; path: string } | null {
	const url = remoteUrl.trim();
	const clean = (path: string) => path.replace(/^\/+/, "").replace(/\/+$/, "").replace(/\.git$/, "");

	// scp-like syntax: [user@]host:path
	const scp = url.match(/^(?:[^@/\s]+@)?([^:/\s]+):(?!\/\/)(.+)$/);
	if (scp) return { host: scp[1].toLowerCase(), path: clean(scp[2]) };

	try {
		const parsed = new URL(url);
		return { host: parsed.hostname.toLowerCase(), path: clean(parsed.pathname) };
	} catch {
		return null;
	}
}

/** Repository name: "git@ssh.bitbucket.org:team/efriendscube.git" -> "efriendscube" */
export function repositoryName(remoteUrl: string): string {
	return parseRemote(remoteUrl)?.path.split("/").pop() || remoteUrl;
}

/** Service name of the host, e.g. "bitbucket" for ssh.bitbucket.org (to match credentials) */
export function hostServiceName(remoteUrl: string): string {
	const host = parseRemote(remoteUrl)?.host ?? "";
	const known = HOST_BY_NAME.get(host);
	if (known) return known.kind;
	const labels = host.split(".");
	return (labels.length > 1 ? labels[labels.length - 2] : labels[0]).toLowerCase();
}

/** Owner and repository of a URL of a known host ("team/repo"), or null */
function knownRepository(url: string): { host: Host; path: string } | null {
	const remote = parseRemote(url);
	const host = remote && HOST_BY_NAME.get(remote.host);
	if (!remote || !host) return null;

	// Web URLs may continue after owner/repo (…/team/repo/src/main/)
	const path = remote.path.split("/").slice(0, 2).join("/");
	return path.includes("/") ? { host, path } : null;
}

/**
 * Turns a URL copied from the browser (e.g. https://bitbucket.org/team/repo/src/main/)
 * into a clone URL (https://bitbucket.org/team/repo.git). Other URLs are returned unchanged.
 */
export function normalizeRepositoryUrl(url: string): string {
	const trimmed = url.trim();
	if (!/^https?:\/\//.test(trimmed)) return trimmed;

	const repo = knownRepository(trimmed);
	return repo ? `https://${repo.host.web}/${repo.path}.git` : trimmed;
}

/**
 * SSH variant of an HTTPS URL of a known host (for SSH key credentials), or null.
 * https://bitbucket.org/team/repo.git -> git@ssh.bitbucket.org:team/repo.git
 */
export function toSshUrl(url: string): string | null {
	if (!/^https?:\/\//.test(url.trim())) return null;
	const repo = knownRepository(url);
	return repo ? `git@${repo.host.ssh}:${repo.path}.git` : null;
}

/** Web links for a remote URL; null for unknown hosts (no guessing of URLs) */
export function gitRepositoryLinks(remoteUrl: string): GitRepositoryLinks | null {
	const remote = parseRemote(remoteUrl);
	const host = remote && HOST_BY_NAME.get(remote.host);
	if (!remote || !host || !remote.path.includes("/")) return null;

	const url = `https://${host.web}/${remote.path}`;
	const branchPath = (branch: string) => branch.split("/").map(encodeURIComponent).join("/");

	switch (host.kind) {
		case "bitbucket":
			return { url, commitUrl: (sha) => `${url}/commits/${sha}`, branchUrl: (b) => `${url}/branch/${branchPath(b)}` };
		case "github":
			return { url, commitUrl: (sha) => `${url}/commit/${sha}`, branchUrl: (b) => `${url}/tree/${branchPath(b)}` };
		case "gitlab":
			return { url, commitUrl: (sha) => `${url}/-/commit/${sha}`, branchUrl: (b) => `${url}/-/tree/${branchPath(b)}` };
	}
}

/**
 * Web page of a repository clone URL, also for unknown (self-hosted) hosts:
 * git@git.example.com:team/repo.git -> https://git.example.com/team/repo.
 * Null if the URL cannot be parsed or has no repository path.
 */
export function repositoryWebUrl(remoteUrl: string): string | null {
	const known = gitRepositoryLinks(remoteUrl);
	if (known) return known.url;
	const remote = parseRemote(remoteUrl);
	return remote && remote.path.includes("/") ? `https://${remote.host}/${remote.path}` : null;
}

/** "origin/main", "refs/remotes/origin/main" -> "main" (Jenkins reports remote-tracking names) */
export function plainBranchName(branch: string): string {
	return branch.replace(/^refs\/remotes\/[^/]+\//, "").replace(/^refs\/heads\//, "").replace(/^origin\//, "");
}
