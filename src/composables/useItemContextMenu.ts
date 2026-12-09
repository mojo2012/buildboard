import type { JenkinsItem } from "#app/api/JenkinsApi.ts";
import { acceptsNewItems } from "#app/composables/useNewItemDialog.ts";
import { reactive, readonly } from "vue";

/**
 * App-wide state of the context menu of sidebar items (one menu, opened by right-click on an
 * item at the mouse position).
 */
const state = reactive({
	item: null as JenkinsItem | null,
	x: 0,
	y: 0,
});

export const itemContextMenu = readonly(state);

/** Items that have a context menu (it would be empty for the others) */
export function hasContextMenu(item: JenkinsItem): boolean {
	return acceptsNewItems(item);
}

export function openItemContextMenu(item: JenkinsItem, event: MouseEvent): void {
	state.item = item;
	state.x = event.clientX;
	state.y = event.clientY;
}

export function closeItemContextMenu(): void {
	state.item = null;
}
