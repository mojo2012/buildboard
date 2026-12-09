/**
 * Readable URLs for Jenkins items.
 *
 * The URL mirrors the Jenkins hierarchy with readable names, e.g. the branch
 * "feature/INNO-1244_redis" (Jenkins: "feature%2FINNO-1244_redis") of Build/efriendscube is
 * /Build/efriendscube/feature/INNO-1244_redis. Going from a project to one of its branches
 * only extends the URL.
 *
 * Going back from the URL is ambiguous on its own (where does the branch name start?),
 * so it is resolved against the item tree: Jenkins doesn't allow "/" in folder or project
 * names, only (encoded) branch names contain one.
 */
import { findItemByPath } from "#app/composables/useItemTree.ts";
import { decodeName } from "#app/utils/itemNames.ts";
import type { RouteLocationNormalizedLoaded, RouteLocationRaw } from "vue-router";

/** "Build/efriendscube/feature%2Fx" -> ["Build", "efriendscube", "feature", "x"] */
export function toPathSegments(fullName: string): string[] {
	return fullName.split("/").map(decodeName).join("/").split("/").filter(Boolean);
}

/**
 * Maps readable path segments back to the Jenkins full name, using the item tree.
 * The longest known path wins; anything below it that isn't in the tree (e.g. a branch
 * discovered after startup) is one branch name below a multibranch project, otherwise
 * plain item names.
 */
export function resolveFullName(segments: string[]): string {
	const parts = segments.join("/").split("/").filter(Boolean);

	for (let n = parts.length; n > 0; n--) {
		const item = findItemByPath(parts.slice(0, n).join("/"));
		if (!item) continue;

		const rest = parts.slice(n);
		if (!rest.length) return item.fullName;
		return `${item.fullName}/${item.type === "multibranch" ? rest.join("%2F") : rest.join("/")}`;
	}

	return parts.join("/");
}

/** Route to the page of an item */
export function itemRoute(fullName: string, query?: Record<string, string>): RouteLocationRaw {
	return { name: "item", params: { path: toPathSegments(fullName) }, query };
}

/** Full name of the item the current route points to (empty if none) */
export function routeFullName(route: RouteLocationNormalizedLoaded): string {
	const param = route.params.path;
	if (!param) return "";

	return resolveFullName(Array.isArray(param) ? param : [param]);
}
