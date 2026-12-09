import { listFolders } from "#app/composables/useItemTree.ts";
import { reactive, readonly } from "vue";

/**
 * App-wide state of the "New project" dialog, so it can be opened from anywhere
 * (sidebar button, context menus, ...) with a preselected folder.
 */
const state = reactive({
	open: false,
	/** Folder (full name) the new item is created in; "" is the Jenkins root */
	parent: "",
});

export const newItemDialog = readonly(state);

export function openNewItemDialog(parent = ""): void {
	state.parent = parent;
	state.open = true;
}

export function closeNewItemDialog(): void {
	state.open = false;
}

/**
 * The folder an item lives in (or the item itself if it is a folder), so a new item
 * lands next to what the user is looking at. "" if it isn't inside a folder.
 */
export function containingFolder(fullName: string): string {
	const folders = new Set(listFolders().map((folder) => folder.fullName));
	const parts = fullName.split("/").filter(Boolean);

	for (let n = parts.length; n > 0; n--) {
		const candidate = parts.slice(0, n).join("/");
		if (folders.has(candidate)) return candidate;
	}
	return "";
}
