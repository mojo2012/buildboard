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

<script lang="ts" src="./Navigation.ts"></script>

<style scoped src="./Navigation.css"></style>
