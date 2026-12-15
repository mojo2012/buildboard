import type { JenkinsItem } from "#app/types/api/JenkinsItem.ts";
import { pageKind } from "#app/api/itemTypes.ts";
import BranchStatusIcon from "#app/components/BranchStatusIcon.vue";
import TreeRow from "#app/components/TreeRow.vue";
import { isFavorite, toggleFavorite } from "#app/composables/useFavorites.ts";
import { childrenOf, expandedItems, hasChildren } from "#app/composables/useItemTree.ts";
import { hasContextMenu, openItemContextMenu } from "#app/composables/useItemContextMenu.ts";
import { acceptsNewItems, openNewItemDialogIn } from "#app/composables/useNewItemDialog.ts";
import { highlightParts, useNavigationFilter } from "#app/composables/useNavigationFilter.ts";
import { publicUrl } from "#app/config/runtime.ts";
import { itemRoute, routeFullName } from "#app/routing/itemRoutes.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import type { NavigationFilter } from "#app/types/composables/NavigationFilter.ts";
import { markRaw } from "vue";
import { Component, Prop, toNative } from "vue-facing-decorator";
import { useRoute, useRouter } from "vue-router";

/** One level of the navigation tree; renders itself recursively for expanded items */
@Component({
	// The name is set explicitly so the recursive <Navigation> in the template
	// also resolves in the minified bundle, where the class name may change
	name: "Navigation",
	components: { BranchStatusIcon, TreeRow },
})
class Navigation extends AbstractComponent {
	@Prop({ type: Array, required: true })
	public items!: JenkinsItem[];

	private router!: ReturnType<typeof useRouter>;
	private route!: ReturnType<typeof useRoute>;
	// Filter from the sidebar (provided by App.vue); hides items outside the matching paths
	private filter: NavigationFilter | undefined;

	// Used by the template
	public readonly acceptsNewItems = acceptsNewItems;
	public readonly childrenOf = childrenOf;
	public readonly hasChildren = hasChildren;
	public readonly isFavorite = isFavorite;
	public readonly openNewItemDialogIn = openNewItemDialogIn;
	public readonly publicUrl = publicUrl;
	public readonly toggleFavorite = toggleFavorite;

	public get visibleItems(): JenkinsItem[] {
		return this.filter ? this.items.filter((item) => this.filter!.isVisible(item)) : this.items;
	}

	public get anySiblingHasChildren(): boolean {
		return this.visibleItems.some(hasChildren);
	}

	/** Resolved once per route change, not per item and render */
	public get selectedFullName(): string {
		return routeFullName(this.route);
	}

	public override async created(): Promise<void> {
		this.router = markRaw(useRouter());
		this.route = markRaw(useRoute());
		const filter = useNavigationFilter();
		this.filter = filter ? markRaw(filter) : undefined;
	}

	public labelParts(item: JenkinsItem): Array<{ text: string; match: boolean }> {
		return highlightParts(item.displayName, this.filter?.terms.value ?? []);
	}

	public isExpanded(item: JenkinsItem): boolean {
		return expandedItems.has(item.fullName);
	}

	public isSelected(item: JenkinsItem): boolean {
		return item.fullName === this.selectedFullName;
	}

	public toggle(item: JenkinsItem): void {
		if (this.isExpanded(item)) expandedItems.delete(item.fullName);
		else expandedItems.add(item.fullName);
	}

	/** Right-click: the app's menu for items that have one (folders), otherwise the browser's */
	public onContextMenu(item: JenkinsItem, event: MouseEvent): void {
		if (!hasContextMenu(item)) return;
		event.preventDefault();
		openItemContextMenu(item, event);
	}

	public onLabelClick(item: JenkinsItem): void {
		// Clicking an item that isn't shown yet opens its page and expands it (never collapses);
		// clicking it again, or an item without a page (folder), toggles it
		if (!this.isSelected(item) && pageKind(item.type)) {
			this.router.push(itemRoute(item.fullName));
			expandedItems.add(item.fullName);
		} else {
			this.toggle(item);
		}
	}
}

export default toNative(Navigation);
