import type { JenkinsItem } from "#app/api/JenkinsApi.ts";
import { childrenOf, expandPathTo, expandedItems } from "#app/composables/useItemTree.ts";
import { decodeName } from "#app/utils/itemNames.ts";
import { computed, inject, provide, ref, watch, type ComputedRef, type InjectionKey, type Ref } from "vue";

export interface NavigationFilter {
	query: Ref<string>;
	isActive: ComputedRef<boolean>;
	/** Search terms (lower case) for highlighting */
	terms: ComputedRef<string[]>;
	/** Item is shown: it matches, has a matching descendant or a matching ancestor */
	isVisible: (item: JenkinsItem) => boolean;
	/** Number of items matching the query themselves */
	matchCount: ComputedRef<number>;
}

const navigationFilterKey: InjectionKey<NavigationFilter> = Symbol("navigationFilter");

interface SearchEntry {
	item: JenkinsItem;
	/** Display name and decoded name, lower case */
	label: string;
	/** Labels of the item and its ancestors */
	path: string;
	children: SearchEntry[];
}

/**
 * Filter for the navigation tree. Creates the filter state and provides it to the
 * (recursive) Navigation components.
 *
 * Matching: every search term must occur in the path of an item (e.g. "efriendscube dev"
 * finds "Build » efriendscube » develop") and at least one term in the item's own name.
 * Ancestors of matches stay visible and are expanded, so the full path is shown;
 * descendants of a match stay visible as well, so a matching folder can still be browsed.
 *
 * selected: full name of the item that is open; it stays expanded when the filter is cleared
 * (e.g. it was found and opened with the filter).
 */
export function provideNavigationFilter(items: Ref<JenkinsItem[]>, selected: () => string | undefined): NavigationFilter {
	const query = ref("");
	const terms = computed(() => query.value.toLowerCase().split(/\s+/).filter(Boolean));
	const isActive = computed(() => terms.value.length > 0);

	// Labels and paths only change with the tree, not with every keystroke
	const searchTree = computed(() => {
		const build = (list: JenkinsItem[], parentPath: string): SearchEntry[] =>
			list.map((item) => {
				const label = `${item.displayName} ${decodeName(item.name)}`.toLowerCase();
				const path = `${parentPath} ${label}`;
				return { item, label, path, children: build(childrenOf(item), path) };
			});
		return build(items.value, "");
	});

	const result = computed(() => {
		const visible = new WeakSet<JenkinsItem>();
		const ancestorsOfMatches: string[] = [];
		let matchCount = 0;

		/** Returns whether the entry or one of its descendants matches */
		const walk = (entry: SearchEntry, ancestorMatched: boolean): boolean => {
			const matches =
				terms.value.every((term) => entry.path.includes(term)) && terms.value.some((term) => entry.label.includes(term));
			if (matches) matchCount++;

			let descendantMatches = false;
			for (const child of entry.children) {
				if (walk(child, ancestorMatched || matches)) descendantMatches = true;
			}

			if (matches || descendantMatches || ancestorMatched) visible.add(entry.item);
			if (descendantMatches) ancestorsOfMatches.push(entry.item.fullName);

			return matches || descendantMatches;
		};

		if (isActive.value) searchTree.value.forEach((entry) => walk(entry, false));

		return { visible, ancestorsOfMatches, matchCount };
	});

	// Expand the path to every match; restore the previous expansion when the filter is cleared,
	// plus the path to the item that is open, so the sidebar keeps showing it
	let expansionBeforeFilter: string[] | null = null;

	watch(result, ({ ancestorsOfMatches }) => {
		if (isActive.value) {
			expansionBeforeFilter ??= [...expandedItems];
			ancestorsOfMatches.forEach((fullName) => expandedItems.add(fullName));
		} else if (expansionBeforeFilter) {
			expandedItems.clear();
			expansionBeforeFilter.forEach((fullName) => expandedItems.add(fullName));
			expansionBeforeFilter = null;

			const fullName = selected();
			if (fullName) expandPathTo(fullName);
		}
	});

	const filter: NavigationFilter = {
		query,
		isActive,
		terms,
		isVisible: (item) => !isActive.value || result.value.visible.has(item),
		matchCount: computed(() => result.value.matchCount),
	};

	provide(navigationFilterKey, filter);

	return filter;
}

/** The filter provided by an ancestor (if any) */
export function useNavigationFilter(): NavigationFilter | undefined {
	return inject(navigationFilterKey, undefined);
}

/**
 * Splits a text into parts for highlighting the search terms (case-insensitive).
 */
export function highlightParts(text: string, terms: string[]): Array<{ text: string; match: boolean }> {
	if (!terms.length) return [{ text, match: false }];

	const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
	const pattern = new RegExp(`(${escaped.join("|")})`, "gi");

	return text
		.split(pattern)
		.filter((part) => part !== "")
		.map((part) => ({ text: part, match: terms.includes(part.toLowerCase()) }));
}
