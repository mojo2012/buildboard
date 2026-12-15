import type { ComputedRef, Ref } from "vue";
import type { JenkinsItem } from "#app/types/api/JenkinsItem.ts";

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
