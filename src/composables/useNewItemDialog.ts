import type { JenkinsItem } from "#app/types/api/JenkinsItem.ts";
import { reactive, readonly } from "vue";

/**
 * App-wide state of the "New item" dialog, so it can be opened from anywhere
 * (sidebar button, context menus, ...) with a preselected folder.
 */
const state = reactive({
	open: false,
	/** Folder (full name) the new item is created in; "" is the Jenkins root */
	parent: "",
	/** The folder can't be changed (opened for a folder, e.g. from its context menu) */
	parentLocked: false,
});

export const newItemDialog = readonly(state);

/** Opens the dialog; with lockParent, the item is always created in that folder */
export function openNewItemDialog(parent = "", options: { lockParent?: boolean } = {}): void {
	state.parent = parent;
	state.parentLocked = options.lockParent ?? false;
	state.open = true;
}

/** Folders new items can be created in by hand (not multibranch projects or organization folders) */
export function acceptsNewItems(item: Pick<JenkinsItem, "type">): boolean {
	return item.type === "folder";
}

/** "New item" for a folder (its context menu, its + in the sidebar): always created in that folder */
export function openNewItemDialogIn(folder: Pick<JenkinsItem, "fullName">): void {
	openNewItemDialog(folder.fullName, { lockParent: true });
}

export function closeNewItemDialog(): void {
	state.open = false;
}
