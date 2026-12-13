<script setup lang="ts">
import type { JenkinsItem } from '#app/api/JenkinsApi.ts';
import { pageKind } from '#app/api/itemTypes.ts';
import BranchStatusIcon from '#app/components/BranchStatusIcon.vue';
import TreeRow from '#app/components/TreeRow.vue';
import { childrenOf, expandedItems, hasChildren } from '#app/composables/useItemTree.ts';
import { hasContextMenu, openItemContextMenu } from '#app/composables/useItemContextMenu.ts';
import { isFavorite, toggleFavorite } from '#app/composables/useFavorites.ts';
import { acceptsNewItems, openNewItemDialogIn } from '#app/composables/useNewItemDialog.ts';
import { highlightParts, useNavigationFilter } from '#app/composables/useNavigationFilter.ts';
import { publicUrl } from '#app/config/runtime.ts';
import { itemRoute, routeFullName } from '#app/routing/itemRoutes.ts';
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';

/** One level of the navigation tree; renders itself recursively for expanded items */
const props = defineProps<{
  items: JenkinsItem[];
}>();

const router = useRouter();
const route = useRoute();

// Filter from the sidebar (provided by App.vue); hides items outside the matching paths
const filter = useNavigationFilter();
const visibleItems = computed(() => filter ? props.items.filter(item => filter.isVisible(item)) : props.items);

const anySiblingHasChildren = computed(() => visibleItems.value.some(hasChildren));

/** Resolved once per route change, not per item and render */
const selectedFullName = computed(() => routeFullName(route));

function labelParts(item: JenkinsItem) {
  return highlightParts(item.displayName, filter?.terms.value ?? []);
}

const isExpanded = (item: JenkinsItem) => expandedItems.has(item.fullName);
const isSelected = (item: JenkinsItem) => item.fullName === selectedFullName.value;

function toggle(item: JenkinsItem) {
  if (isExpanded(item)) expandedItems.delete(item.fullName);
  else expandedItems.add(item.fullName);
}

/** Right-click: the app's menu for items that have one (folders), otherwise the browser's */
function onContextMenu(item: JenkinsItem, event: MouseEvent) {
  if (!hasContextMenu(item)) return;
  event.preventDefault();
  openItemContextMenu(item, event);
}

function onLabelClick(item: JenkinsItem) {
  // Clicking an item that isn't shown yet opens its page and expands it (never collapses);
  // clicking it again, or an item without a page (folder), toggles it
  if (!isSelected(item) && pageKind(item.type)) {
    router.push(itemRoute(item.fullName));
    expandedItems.add(item.fullName);
  } else {
    toggle(item);
  }
}
</script>

<template>
  <ul class="tree-view-list" :class="{ 'leaves-only': !anySiblingHasChildren }">
    <li v-for="item in visibleItems" :key="item.url ?? item.name" class="tree-view-item">
      <TreeRow :expandable="hasChildren(item)" :expanded="isExpanded(item)" :spacer="anySiblingHasChildren"
               :selected="isSelected(item)" @toggle="toggle(item)" @label="onLabelClick(item)"
               @contextmenu="onContextMenu(item, $event)">
        <template #icon>
          <BranchStatusIcon v-if="item.type == 'workflow-job'" class="tree-icon" :name="item.name" :color="'color' in item ? item.color : undefined" />
          <img v-else :src="publicUrl(`icons/${item.type === 'other-job' ? 'pipeline' : item.type}.svg`)" width="16" height="16" alt="" />
        </template>
        <span :title="item.displayName"><template v-for="(part, i) in labelParts(item)" :key="i"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
        <template #actions>
          <button type="button" class="item-star" :class="{ active: isFavorite(item.fullName) }"
                  :title="isFavorite(item.fullName) ? 'Remove from favorites' : 'Add to favorites'"
                  @click.stop="toggleFavorite(item.fullName)">
            <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
              <path d="M8 1.5l2 4.1 4.5.6-3.3 3.1.8 4.5L8 11.7l-4 2.1.8-4.5L1.5 6.2 6 5.6z"
                    :fill="isFavorite(item.fullName) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
            </svg>
          </button>
          <button v-if="acceptsNewItems(item)" type="button" class="item-add" title="New item in this folder"
                  :aria-label="`New item in ${item.displayName}`" @click.stop="openNewItemDialogIn(item)">
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
            </svg>
          </button>
        </template>
      </TreeRow>

      <!-- Recursive rendering: If item is expanded and has children, render another Navigation component -->
      <Navigation v-if="hasChildren(item) && isExpanded(item)" :items="childrenOf(item)" class="nested-list" />
    </li>
  </ul>
</template>

<style scoped>
mark {
  background: var(--primary-color-light);
  color: inherit;
  border-radius: 2px;
}
</style>
