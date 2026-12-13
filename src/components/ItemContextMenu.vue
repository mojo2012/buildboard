<script setup lang="ts">
import { useDismiss } from '#app/composables/useDismiss.ts';
import { closeItemContextMenu, itemContextMenu } from '#app/composables/useItemContextMenu.ts';
import { isFavorite, toggleFavorite } from '#app/composables/useFavorites.ts';
import { acceptsNewItems, openNewItemDialogIn } from '#app/composables/useNewItemDialog.ts';
import { displayPath } from '#app/utils/itemNames.ts';
import { nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';

/** Context menu of a sidebar item (folders: "New item…" in that folder) */
const menu = useTemplateRef<HTMLElement>('menu');
const position = ref({ left: 0, top: 0 });

useDismiss(menu, () => !!itemContextMenu.item, closeItemContextMenu);

// At the mouse position, moved back into the window if it would stick out
watch(() => itemContextMenu.item && [itemContextMenu.x, itemContextMenu.y], async (open) => {
  if (!open) return;
  position.value = { left: itemContextMenu.x, top: itemContextMenu.y };
  await nextTick();
  const rect = menu.value?.getBoundingClientRect();
  if (!rect) return;
  position.value = {
    left: Math.max(4, Math.min(itemContextMenu.x, window.innerWidth - rect.width - 4)),
    top: Math.max(4, Math.min(itemContextMenu.y, window.innerHeight - rect.height - 4)),
  };
  menu.value?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
});

// Scrolling (e.g. the sidebar) would leave it behind
const closeOnScroll = () => itemContextMenu.item && closeItemContextMenu();
onMounted(() => window.addEventListener('scroll', closeOnScroll, true));
onUnmounted(() => window.removeEventListener('scroll', closeOnScroll, true));

function toggleFav() {
  const item = itemContextMenu.item!;
  closeItemContextMenu();
  toggleFavorite(item.fullName);
}
function newItem() {
  const folder = itemContextMenu.item!;
  closeItemContextMenu();
  openNewItemDialogIn(folder);
}
</script>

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

<style scoped>
.context-menu {
  position: fixed;
  z-index: 20;
  min-width: 12rem;
  padding: 0.3rem 0;
  background: white;
  border: 1px solid #ccc;
  border-radius: 6px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.15);
  font-size: 0.92rem;
  text-align: left;
}

.menu-title {
  padding: 0.2rem 0.8rem 0.35rem;
  border-bottom: 1px solid #eee;
  margin-bottom: 0.25rem;
  color: var(--color-muted);
  font-size: 0.8rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 18rem;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 0.4rem 0.8rem;
  border: none;
  background: none;
  color: inherit;
  text-align: left;
  white-space: nowrap;
}

.menu-item:hover,
.menu-item:focus {
  outline: none;
  background: rgba(0, 0, 0, 0.06);
}
</style>
