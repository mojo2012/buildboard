import type { JenkinsApi } from "#app/api/JenkinsApi.ts";
import type { JenkinsItem } from "#app/types/api/JenkinsItem.ts";
import { displaySegments } from "#app/utils/itemNames.ts";
import { computed, reactive, shallowRef } from "vue";

/**
 * The navigation tree: all folders, projects and jobs, loaded once at startup.
 * Also used to resolve readable URLs (see routing/itemRoutes.ts).
 *
 * The tree itself is not deeply reactive (it is only ever replaced as a whole);
 * which items are expanded in the sidebar is kept separately, by full name.
 */
export const itemTree = shallowRef<JenkinsItem[]>([]);

/** Full names of the items expanded in the sidebar */
export const expandedItems = reactive(new Set<string>());

export function childrenOf(item: JenkinsItem): JenkinsItem[] {
	return "jobs" in item ? item.jobs : [];
}

export function hasChildren(item: JenkinsItem): boolean {
	return childrenOf(item).length > 0;
}

/** Calls visit for every item of the tree, parents before their children */
export function walkItems(items: JenkinsItem[], visit: (item: JenkinsItem) => void): void {
	for (const item of items) {
		visit(item);
		walkItems(childrenOf(item), visit);
	}
}

/** Lookups built once per tree: by full name and by readable path ("Build/app/feature/x") */
const index = computed(() => {
	const byFullName = new Map<string, JenkinsItem>();
	const byPath = new Map<string, JenkinsItem>();

	walkItems(itemTree.value, (item) => {
		byFullName.set(item.fullName, item);
		byPath.set(displaySegments(item.fullName).join("/"), item);
	});

	return { byFullName, byPath };
});

/** Finds an item by its Jenkins full name */
export function findItem(fullName: string): JenkinsItem | undefined {
	return index.value.byFullName.get(fullName);
}

/** Finds an item by its readable path (decoded names), e.g. "Build/app/feature/x" */
export function findItemByPath(path: string): JenkinsItem | undefined {
	return index.value.byPath.get(path);
}

/** Expands the item and all its ancestors, so it is visible in the sidebar */
export function expandPathTo(fullName: string): void {
	const parts = fullName.split("/").filter(Boolean);
	for (let n = 1; n <= parts.length; n++) {
		expandedItems.add(parts.slice(0, n).join("/"));
	}
}

/** Loads the tree */
export async function loadItemTree(jenkins: JenkinsApi): Promise<void> {
	itemTree.value = await jenkins.getAllItems();
}

/**
 * Reloads the tree, e.g. after an item was created. Expanded items stay expanded;
 * with expandTo, the path to that item (full name) is expanded as well.
 */
export async function reloadItemTree(jenkins: JenkinsApi, expandTo?: string): Promise<void> {
	await loadItemTree(jenkins);
	if (expandTo) expandPathTo(expandTo.split("/").slice(0, -1).join("/"));
}

/** Folders that can contain new items (not multibranch projects or organization folders) */
export function listFolders(): JenkinsItem[] {
	const folders: JenkinsItem[] = [];
	walkItems(itemTree.value, (item) => {
		if (item.type === "folder") folders.push(item);
	});
	return folders.sort((a, b) => a.fullName.localeCompare(b.fullName));
}
