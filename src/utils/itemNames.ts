/**
 * Jenkins item names: full names use "/" between items, and a "/" inside a name
 * (branch "feature/x") is encoded as "%2F" ("Build/app/feature%2Fx").
 */

/** Decodes a Jenkins name ("feature%2Fx" -> "feature/x"); invalid encodings are returned as is */
export function decodeName(name: string): string {
	try {
		return decodeURIComponent(name);
	} catch {
		return name;
	}
}

/** Readable parts of a full name: "Build/app/feature%2Fx" -> ["Build", "app", "feature/x"] */
export function displaySegments(fullName: string): string[] {
	return fullName.split("/").filter(Boolean).map(decodeName);
}

/** Readable full name: "Build/app/feature%2Fx" -> "Build › app › feature/x" */
export function displayPath(fullName: string, separator = " › "): string {
	return displaySegments(fullName).join(separator);
}

/**
 * Job full name from a Jenkins URL,
 * e.g. https://host/job/Build/job/app/job/develop/301/ -> "Build/app/develop".
 * Names are decoded once, so a branch "feature/x" keeps its Jenkins name "feature%2Fx".
 */
export function fullNameFromUrl(url: string): string {
	const segments = new URL(url, window.location.origin).pathname.split("/");
	const names: string[] = [];

	for (let i = 0; i < segments.length - 1; i++) {
		if (segments[i] === "job") names.push(decodeName(segments[i + 1]));
	}

	return names.join("/");
}
