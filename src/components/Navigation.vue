<script setup lang="ts">
import type { JenkinsItem } from '#app/api/JenkinsApi.ts';
import { pageKind } from '#app/api/itemTypes.ts';
import BranchStatusIcon from '#app/components/BranchStatusIcon.vue';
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
      <div class="item-content" @contextmenu="onContextMenu(item, $event)">

        <button v-if="hasChildren(item)" @click="toggle(item)" class="toggle-button" :aria-expanded="isExpanded(item)">
          <img :src="publicUrl('icons/arrow-down.svg')" class="arrow" :class="{'arrow-down': isExpanded(item), 'arrow-right': !isExpanded(item) }">
        </button>

        <!-- Placeholder keeps icons aligned with siblings that have an expand arrow;
             without such siblings (e.g. the branches of a project) the whole level is indented instead -->
        <span v-else-if="anySiblingHasChildren" class="spacer"></span>

        <template v-if="item.type == 'workflow-job'">
          <BranchStatusIcon class="tree-icon" :name="item.name" :color="'color' in item ? item.color : undefined" />
        </template>
        <template v-else>
          <img :src="publicUrl(`icons/${item.type === 'other-job' ? 'pipeline' : item.type}.svg`)" width="16" height="16" />
        </template>

        <span class="item-text" :class="{'item-selected': isSelected(item)}" @click="onLabelClick(item)" :title="item.displayName"><template v-for="(part, i) in labelParts(item)" :key="i"><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>

        <!-- Bookmark toggle, shown on hover (always while bookmarked) -->
        <button type="button" class="item-star" :class="{ active: isFavorite(item.fullName) }"
                :title="isFavorite(item.fullName) ? 'Remove from favorites' : 'Add to favorites'"
                :aria-label="`${isFavorite(item.fullName) ? 'Remove' : 'Add'} ${item.displayName} ${isFavorite(item.fullName) ? 'from' : 'to'} favorites`"
                @click.stop="toggleFavorite(item.fullName)">
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <path d="M8 1.5l2 4.1 4.5.6-3.3 3.1.8 4.5L8 11.7l-4 2.1.8-4.5L1.5 6.2 6 5.6z"
                  :fill="isFavorite(item.fullName) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
          </svg>
        </button>

        <!-- Shown on hover: new item in this folder (like its context menu) -->
        <button v-if="acceptsNewItems(item)" type="button" class="item-add" title="New item in this folder"
                :aria-label="`New item in ${item.displayName}`" @click.stop="openNewItemDialogIn(item)">
          <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
            <path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
          </svg>
        </button>
      </div>

      <!-- Recursive rendering: If item is expanded and has children, render another Navigation component -->
      <Navigation v-if="hasChildren(item) && isExpanded(item)" :items="childrenOf(item)" class="nested-list" />
    </li>
  </ul>
</template>

<style scoped>
/* Column of the expand arrows and width of an icon (16px + 2 x 5px padding) */
.tree-view-list {
  --toggle-width: 25px;
  --icon-box: 26px;
}

.arrow {
  /* Centered in the arrow column by the toggle button (no padding, unlike the item icons) */
  display: block;
  padding: 0;
  height: 16px;
  width: 16px;
}

.arrow-right {
  transform: rotate(-90deg);
}

.tree-view-list {
  list-style-type: none;
  padding-left: 5px;
  margin: 0;
}

/* A level with expandable items: indented by the arrow column, so a child's arrow
   sits right below its parent's icon */
.tree-view-list.nested-list {
  padding-left: var(--toggle-width);
}

/* A level of leaves only (e.g. the branches of a project): the items start, icon included,
   below the parent's label, so they are clearly told apart from leaf siblings of the parent */
.tree-view-list.nested-list.leaves-only {
  padding-left: calc(var(--toggle-width) + var(--icon-box) - 5px);
}

.tree-view-item {
  margin: 5px 0;
}

.item-content {
  position: relative;
  display: flex;
  align-items: center;
  cursor: pointer;
}

/* At the right end of the row, over the end of a long label; only while the row is hovered
   (or the button has the keyboard focus) */
.item-star {
  position: absolute;
  right: 0;
  display: none;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: var(--primary-background-color-light);
  color: inherit;
  cursor: pointer;
}
.item-content:hover .item-star,
.item-star.active,
.item-star:focus-visible { display: flex; }
.item-add {
  position: absolute;
  right: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: var(--primary-background-color-light);
  box-shadow: -6px 0 6px var(--primary-background-color-light);
  color: #666;
  opacity: 0;
}

.item-content:hover .item-add,
.item-add:focus-visible {
  opacity: 1;
}

.item-add:hover {
  background: var(--primary-color-light);
  color: var(--color-text);
}

/* Only the label may shrink; keep toggle, spacer and icons at fixed width */
.item-content > :not(.item-text) {
  flex-shrink: 0;
}

/* As high as the icons; centers the arrow both ways, independent of the text's line height */
.toggle-button {
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  padding: 0;
  width: var(--toggle-width);
  height: var(--icon-box);
  flex-shrink: 0;
  outline: none;
}

img {
  padding: 5px;
}

/* Same box as the <img> icons (16px + 5px padding) */
.tree-icon {
  padding: 5px;
  box-sizing: content-box;
}

.spacer {
  display: inline-block;
  /* Same width as the toggle button, so icons of leaves and parents line up */
  width: var(--toggle-width);
  height: 1em;
}

.item-text {
  flex-grow: 1;
  min-width: 0;
  text-align: left;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;

  &.item-selected {
    font-weight: bold;
  }
}

mark {
  background: var(--primary-color-light);
  color: inherit;
  border-radius: 2px;
}

</style>
