import { useDismiss } from "#app/composables/useDismiss.ts";
import { isFavorite, toggleFavorite } from "#app/composables/useFavorites.ts";
import { closeItemContextMenu, itemContextMenu as itemContextMenuState } from "#app/composables/useItemContextMenu.ts";
import { acceptsNewItems, openNewItemDialogIn } from "#app/composables/useNewItemDialog.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { displayPath } from "#app/utils/itemNames.ts";
import { computed, nextTick, watch } from "vue";
import { Component, Ref, toNative } from "vue-facing-decorator";

/** Context menu of a sidebar item (folders: "New item…" in that folder) */
@Component({})
class ItemContextMenu extends AbstractComponent {
	public position = { left: 0, top: 0 };

	@Ref("menu")
	private menuElement?: HTMLElement;

	// Used by the template
	public readonly acceptsNewItems = acceptsNewItems;
	public readonly displayPath = displayPath;
	public readonly isFavorite = isFavorite;

	public get itemContextMenu() {
		return itemContextMenuState;
	}

	public override async created(): Promise<void> {
		useDismiss(
			computed(() => this.menuElement ?? null),
			() => !!itemContextMenuState.item,
			closeItemContextMenu,
		);

		// At the mouse position, moved back into the window if it would stick out
		watch(
			() => itemContextMenuState.item && [itemContextMenuState.x, itemContextMenuState.y],
			async (open) => {
				if (!open) return;
				this.position = { left: itemContextMenuState.x, top: itemContextMenuState.y };
				await nextTick();
				const rect = this.menuElement?.getBoundingClientRect();
				if (!rect) return;
				this.position = {
					left: Math.max(4, Math.min(itemContextMenuState.x, window.innerWidth - rect.width - 4)),
					top: Math.max(4, Math.min(itemContextMenuState.y, window.innerHeight - rect.height - 4)),
				};
				this.menuElement?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
			},
		);
	}

	public override async mounted(): Promise<void> {
		window.addEventListener("scroll", this.closeOnScroll, true);
	}

	public override async unmounted(): Promise<void> {
		window.removeEventListener("scroll", this.closeOnScroll, true);
	}

	// Scrolling (e.g. the sidebar) would leave it behind
	private closeOnScroll(): void {
		if (itemContextMenuState.item) closeItemContextMenu();
	}

	public toggleFav(): void {
		const item = itemContextMenuState.item!;
		closeItemContextMenu();
		toggleFavorite(item.fullName);
	}

	public newItem(): void {
		const folder = itemContextMenuState.item!;
		closeItemContextMenu();
		openNewItemDialogIn(folder);
	}
}

export default toNative(ItemContextMenu);
