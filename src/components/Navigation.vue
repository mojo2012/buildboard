<script setup lang="ts">
import type { JenkinsItem } from '#app/api/JenkinsApi.ts';
import { onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

type NavigationItem = JenkinsItem & {
  isExpanded?: boolean;
  isSelected?: boolean;
}

const router = useRouter()
const route = useRoute()

// Define the structure for a tree item, allowing for recursive nesting
// interface TreeItem {
//   [key: string]: any; // Allow any properties
//   // We expect children to be an array of the same type, but TS needs help here
//   // This will be dynamically accessed via childrenProperty prop
// }

const props = defineProps<{
  items: NavigationItem[]; // Array of root-level objects
  displayProperty: string; // Property name to display for the node text
  childrenProperty: string; // Property name that holds the array of child nodes
}>()

// Use a Set to keep track of which items are expanded.
// Storing the actual item object reference works well here.
const showItem = (item: NavigationItem) => {
  if (item?.type == "workflow-job") {
    router.push({ name: 'branch', params: { branch: item.fullName } })
  }
};

const expandItem = (item: NavigationItem) => {
  item.isExpanded = !isExpanded(item);
};

// Function to toggle the expanded state of an item
function onToggleExpandButtonClick(item: NavigationItem) {
  expandItem(item);
}

function onTreeLabelClick(item: NavigationItem) {
  showItem(item);
  expandItem(item);
}

// Function to check if an item is currently expanded
const isExpanded = (item: NavigationItem): boolean => {
  return item.isExpanded ?? false;
}

const isSelected = (item: NavigationItem): boolean => {
  return item.fullName == route.params.branch;
}

// Helper computed property to check if an item has children
// Using computed avoids recalculating this in the template repeatedly
function hasChildren(item: NavigationItem): boolean {
  const children = item[props.childrenProperty];
  return Array.isArray(children) && children.length > 0;
}

// Try expanding when both route param and items are available
function expandItemsToMatchRoute() {
  const branch = route.params.branch as string;
  const items = props.items;

  if (branch && items.length > 0) {
    const parts = branch.split('/');
    let currentLevel = items;

    for (const part of parts) {
      const found = currentLevel.find(i => i.name === part);
      if (found) {
        expandItem(found);
        currentLevel = found[props.childrenProperty] || [];
      } else {
        break
      }
    }
  }
}

onMounted(() => {
  // attempt once on mount
  expandItemsToMatchRoute();
});

// Watch items prop. When the tree data has been loaded, attempt expand.
watch(() => props.items.length, (newLength) => {
  if (newLength > 0) {
    expandItemsToMatchRoute();
  }
});

</script>

<template>
  <ul class="tree-view-list">
    <li v-for="(item, index) in items" :key="index" class="tree-view-item">
      <div class="item-content">

        <button v-if="hasChildren(item)" @click="onToggleExpandButtonClick(item)" class="toggle-button" :aria-expanded="isExpanded(item)">
          <img src="/icons/arrow-down.svg" class="arrow" :class="{'arrow-down': isExpanded(item), 'arrow-right': !isExpanded(item) }">
        </button>

        <span v-else class="spacer"></span> <!-- Placeholder for alignment -->

        <template v-if="item.type == 'workflow-job'">
          <!-- <img :src="'../assets/icons/' + item.type + (item.success ? '-success' : '-fail') + '.svg'" width="16" height="16" /> -->
          <img :src="'/icons/' + item.type + '.svg'" width="16" height="16" />
        </template>
        <template v-else>
          <img :src="'/icons/' + item.type + '.svg'" width="16" height="16" />
        </template>

        <span class="item-text" :class="{'item-selected': isSelected(item)}" @click="onTreeLabelClick(item)" :title="item[displayProperty]">{{ item[displayProperty] }}</span>
        <!-- <RouterLink class="item-text" to="/">Go to Home</RouterLink> -->
      </div>

      <!-- Recursive rendering: If item is expanded and has children, render another Navigation component -->
      <Navigation v-if="hasChildren(item) && isExpanded(item)" :items="item[childrenProperty]" :display-property="displayProperty"
                  :children-property="childrenProperty" class="nested-list" />
    </li>
  </ul>
</template>

<style scoped>
ul {
  padding-left: 5px !important;
}

.arrow {
  padding-bottom: 2px;
  height: 16px;
  width: 16px;
}

.arrow-right {
  transform: rotate(-90deg);
}

.tree-view-list {
  list-style-type: none;
  padding-left: 20px;
  /* Indentation for nested lists */
  margin: 0;
}

.tree-view-item {
  margin: 5px 0;
}

.item-content {
  display: flex;
  align-items: center;
  cursor: pointer;
}

.toggle-button {
  background: none;
  border: none;
  font-family: monospace;
  font-size: 1em;
  padding: 0;
  width: 25px;
  /* Ensure consistent width for alignment */
  text-align: center;
  outline: none;
}

img {
  padding: 5px;
}

.spacer {
  display: inline-block;
  width: 25px;
  /* Match toggle button width */
  height: 1em;
  /* Match approximate button height */
  margin-right: 5px;
}

.item-text {
  flex-grow: 1;
  text-align: left;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;

  &.item-selected {
    font-weight: bold;
  }
}

.nested-list {
  /* Inherits padding-left from .tree-view-list for further nesting */
}
</style>
