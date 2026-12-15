<template>
  <div v-if="itemContextMenu.item" ref="menu" class="context-menu" role="menu"
       :aria-label="displayPath(itemContextMenu.item.fullName)"
       :style="{ left: position.left + 'px', top: position.top + 'px' }" @contextmenu.prevent>
    <div class="menu-title">{{ itemContextMenu.item.displayName }}</div>
    <button v-if="acceptsNewItems(itemContextMenu.item)" type="button" role="menuitem" class="menu-item" @click="newItem">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>
      New item…
    </button>
    <button type="button" role="menuitem" class="menu-item" @click="toggleFav">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M8 1.5l2 4.1 4.5.6-3.3 3.1.8 4.5L8 11.7l-4 2.1.8-4.5L1.5 6.2 6 5.6z"
              :fill="isFavorite(itemContextMenu.item.fullName) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" />
      </svg>
      {{ isFavorite(itemContextMenu.item.fullName) ? 'Remove from favorites' : 'Add to favorites' }}
    </button>
  </div>
</template>

<script lang="ts" src="./ItemContextMenu.ts"></script>

<style scoped src="./ItemContextMenu.css"></style>
