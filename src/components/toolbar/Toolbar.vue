<script setup lang="ts">
import ToolbarButton from '#app/components/toolbar/ToolbarButton.vue';
import ToolbarIconSvg from '#app/components/toolbar/ToolbarIconSvg.vue';
import type { ToolbarAction } from '#app/components/toolbar/types.ts';
import { useDismiss } from '#app/composables/useDismiss.ts';
import { computed, nextTick, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';

/**
 * Row of buttons that never wraps: what doesn't fit moves, from the right, into a "more" menu.
 * Actions with `end` sit at the right end. The widths come from a hidden copy of all buttons,
 * so they are known even for the buttons that are in the menu.
 */
const props = defineProps<{
  actions: ToolbarAction[];
}>();

const root = useTemplateRef<HTMLElement>('root');
const measureRow = useTemplateRef<HTMLElement>('measureRow');

/** In visual order: start actions, then end actions; hidden from the end of this list */
const ordered = computed(() => [...props.actions.filter((a) => !a.end), ...props.actions.filter((a) => a.end)]);

const visibleCount = ref(Infinity);
const visible = computed(() => ordered.value.slice(0, visibleCount.value));
const overflow = computed(() => ordered.value.slice(visibleCount.value));
const visibleStart = computed(() => visible.value.filter((a) => !a.end));
const visibleEnd = computed(() => visible.value.filter((a) => a.end));

function layout() {
  if (!root.value || !measureRow.value) return;

  const available = root.value.clientWidth;
  const gap = parseFloat(getComputedStyle(root.value).columnGap) || 0;
  const elements = [...measureRow.value.children] as HTMLElement[];
  // The last element of the copy is the "more" button
  const moreWidth = elements[elements.length - 1].offsetWidth;
  const widths = elements.slice(0, -1).map((element) => element.offsetWidth);

  let count = widths.length;
  const widthOf = (n: number) =>
    widths.slice(0, n).reduce((sum, width) => sum + width, 0) + gap * Math.max(0, n - 1) + (n < widths.length ? gap + moreWidth : 0);
  while (count > 0 && widthOf(count) > available) count--;
  visibleCount.value = count;
}

let observer: ResizeObserver | undefined;

onMounted(() => {
  observer = new ResizeObserver(() => layout());
  observer.observe(root.value!);
  layout();
});

onUnmounted(() => observer?.disconnect());

// Labels change (e.g. "Scanning..."), so do the widths
watch(() => props.actions.map((a) => `${a.id}:${a.label}`).join('|'), () => nextTick(layout));

/* The "more" menu */
const isMenuOpen = ref(false);
const menu = useTemplateRef<HTMLElement>('menu');
useDismiss(menu, () => isMenuOpen.value, () => (isMenuOpen.value = false));

// Closes when it gets empty (the toolbar got wider)
watch(() => overflow.value.length, (length) => {
  if (length === 0) isMenuOpen.value = false;
});

function runFromMenu(action: ToolbarAction) {
  isMenuOpen.value = false;
  action.onClick?.();
}
</script>

<template>
  <div ref="root" class="toolbar">
    <ToolbarButton v-for="action in visibleStart" :key="action.id" :action="action" />
    <span class="toolbar-spacer"></span>
    <ToolbarButton v-for="action in visibleEnd" :key="action.id" :action="action" />

    <div v-if="overflow.length" ref="menu" class="toolbar-more">
      <button type="button" class="btn more-button" title="More actions" aria-haspopup="true" :aria-expanded="isMenuOpen"
              @click="isMenuOpen = !isMenuOpen">⋯</button>
      <ul v-if="isMenuOpen" class="header-dropdown more-menu" role="menu">
        <li v-for="action in overflow" :key="action.id" role="none">
          <a v-if="action.href" :href="action.href" target="_blank" rel="noopener" role="menuitem" class="menu-item"
             :title="action.title" @click="isMenuOpen = false">
            <span class="menu-icon"><ToolbarIconSvg v-if="action.icon" :icon="action.icon" :spinning="action.busy" /></span>
            {{ action.label }}
            <ToolbarIconSvg icon="external" />
          </a>
          <button v-else type="button" role="menuitem" class="menu-item" :disabled="action.disabled" :title="action.title"
                  @click="runFromMenu(action)">
            <span class="menu-icon"><ToolbarIconSvg v-if="action.icon" :icon="action.icon" :spinning="action.busy" /></span>
            {{ action.label }}
          </button>
        </li>
      </ul>
    </div>

    <!-- Hidden copy of all buttons (and the "more" button), for their widths -->
    <div ref="measureRow" class="toolbar-measure" aria-hidden="true">
      <ToolbarButton v-for="action in ordered" :key="action.id" :action="action" tabindex="-1" />
      <button type="button" class="btn more-button" tabindex="-1">⋯</button>
    </div>
  </div>
</template>

<style scoped>
.toolbar {
  position: relative;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.toolbar-spacer {
  flex: 1;
}

/* Takes no room (and causes no scrolling); the buttons inside keep their natural width */
.toolbar-measure {
  position: absolute;
  top: 0;
  left: 0;
  width: 0;
  height: 0;
  overflow: hidden;
  display: flex;
  gap: 0.5rem;
  visibility: hidden;
  pointer-events: none;
}

.toolbar-measure > * {
  flex-shrink: 0;
}

.toolbar-more {
  position: relative;
}

.more-button {
  padding-left: 0.6rem;
  padding-right: 0.6rem;
  letter-spacing: 0.05em;
}

.more-menu {
  list-style: none;
  margin: 0;
  padding: 0.3rem 0;
  min-width: 13rem;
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
  font-weight: normal;
  text-align: left;
  white-space: nowrap;
  text-decoration: none;
}

.menu-item:hover:not(:disabled),
.menu-item:focus-visible {
  outline: none;
  background: var(--primary-background-color);
  text-decoration: none;
}

.menu-item:disabled {
  opacity: 0.5;
}

/* Labels line up, with or without icon */
.menu-icon {
  display: inline-flex;
  width: 14px;
}
</style>
