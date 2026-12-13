<script setup lang="ts">
import { publicUrl } from '#app/config/runtime.ts';

/** One row of the sidebar tree, shared by the explorer and the favorites section */
defineProps<{
  expandable?: boolean;
  expanded?: boolean;
  selected?: boolean;
  /** Placeholder in the toggle column, so icons line up with expandable siblings */
  spacer?: boolean;
}>();

defineEmits<{ toggle: []; label: [] }>();
</script>

<template>
  <div class="item-content">
    <button v-if="expandable" type="button" class="toggle-button" :aria-expanded="expanded" @click="$emit('toggle')">
      <img :src="publicUrl('icons/arrow-down.svg')" class="arrow" :class="{ 'arrow-down': expanded, 'arrow-right': !expanded }" alt="" />
    </button>
    <span v-else-if="spacer" class="spacer"></span>
    <slot name="icon" />
    <span class="item-text" :class="{ 'item-selected': selected }" @click="$emit('label')"><slot /></span>
    <slot name="actions" />
  </div>
</template>

<style scoped>
.arrow {
  display: block;
  padding: 0;
  height: 16px;
  width: 16px;
}
.arrow-right { transform: rotate(-90deg); }
.item-content {
  position: relative;
  display: flex;
  align-items: center;
  cursor: pointer;
}
.item-content > :not(.item-text) { flex-shrink: 0; }
.toggle-button {
  display: flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  padding: 0;
  width: var(--toggle-width, 25px);
  height: var(--icon-box, 26px);
  flex-shrink: 0;
  outline: none;
}
.spacer {
  display: inline-block;
  width: var(--toggle-width, 25px);
  height: 1em;
}
.item-text {
  flex-grow: 1;
  min-width: 0;
  text-align: left;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
  &.item-selected { font-weight: bold; }
}
:slotted(img) { padding: 5px; }
:slotted(.tree-icon) { padding: 5px; box-sizing: content-box; }
:slotted(.item-star), :slotted(.item-remove) {
  position: absolute; right: 0; display: none; align-items: center; justify-content: center;
  width: 20px; height: 20px; padding: 0; border: none; border-radius: 4px;
  background: var(--primary-background-color-light); color: inherit; cursor: pointer;
}
.item-content:hover :slotted(.item-star), .item-content:hover :slotted(.item-remove),
:slotted(.item-star.active), :slotted(.item-star:focus-visible) { display: flex; }
:slotted(.item-add) {
  position: absolute; right: 20px; display: flex; align-items: center; justify-content: center;
  width: 20px; height: 20px; padding: 0; border: none; border-radius: 4px;
  background: var(--primary-background-color-light);
  box-shadow: -6px 0 6px var(--primary-background-color-light); color: #666; opacity: 0;
}
.item-content:hover :slotted(.item-add), :slotted(.item-add:focus-visible) { opacity: 1; }
:slotted(.item-add:hover) { background: var(--primary-color-light); color: var(--color-text); }
:slotted(.count-pill) {
  margin-left: auto; padding: 0 0.45rem; border-radius: 999px;
  background: var(--primary-background-color); color: var(--color-muted);
  font-size: 0.8rem; font-weight: normal;
}
/* Action icons never show a focus outline on click */
:slotted(.item-star:focus), :slotted(.item-add:focus), :slotted(.item-remove:focus) {
  outline: none;
}
</style>
