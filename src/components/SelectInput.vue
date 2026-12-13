<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

/**
 * The one dropdown component: a select, or with `editable` an autocomplete
 * text input. Options are strings or { value, label } pairs.
 */
const props = defineProps<{
  id?: string;
  placeholder?: string;
  options: (string | { value: string; label: string })[];
  editable?: boolean;
  disabled?: boolean;
  loading?: boolean;
}>();
const model = defineModel<string>({ required: true });
const open = ref(false);
const showAll = ref(false);
const root = ref<HTMLElement | null>(null);

const normalized = computed(() =>
  props.options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o)));
const selectedLabel = computed(() =>
  normalized.value.find((o) => o.value === model.value)?.label ?? model.value);
const matches = computed(() => {
  if (!props.editable || showAll.value) return normalized.value;
  const query = model.value.trim().toLowerCase();
  return normalized.value.filter((o) => !query || o.label.toLowerCase().includes(query) || o.value.toLowerCase().includes(query));
});
let suppressFocusOpen = false;
function toggleFromChevron() {
  showAll.value = true;
  open.value = !open.value;
  suppressFocusOpen = true;
  (root.value?.querySelector('input, .select-button') as HTMLElement | null)?.focus();
  suppressFocusOpen = false;
}
function onFocus() {
  if (!suppressFocusOpen) open.value = true;
}
function pick(value: string) {
  model.value = value;
  open.value = false;
}
function onDocumentClick(event: MouseEvent) {
  if (!root.value?.contains(event.target as Node)) open.value = false;
}
onMounted(() => document.addEventListener('click', onDocumentClick));
onBeforeUnmount(() => document.removeEventListener('click', onDocumentClick));
</script>

<template>
  <div ref="root" class="select-input">
    <input v-if="editable" :id="id" type="text" :disabled="disabled || loading" :placeholder="placeholder" :value="model" autocomplete="off"
           @input="model = ($event.target as HTMLInputElement).value; open = true; showAll = false"
           @focus="onFocus" />
    <button v-else :id="id" type="button" class="select-button" :disabled="disabled || loading" @click="open = !open" @focus="onFocus">
      <span>{{ selectedLabel }}</span>
    </button>
    <span v-if="loading" class="chevron" aria-hidden="true"><span class="spinner"></span></span>
    <button v-else type="button" class="chevron" aria-label="Show options"
            :disabled="disabled" @mousedown.prevent @click="toggleFromChevron">
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    </button>
    <ul v-if="open && matches.length" class="options">
      <li v-for="option in matches" :key="option.value">
        <button type="button" :class="{ selected: option.value === model }"
                @mousedown.prevent="pick(option.value)">{{ option.label }}</button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.select-input { position: relative; border-radius: 4px; }
.select-input:focus-within { outline: 2px solid #222; outline-offset: -1px; }
.select-input input:focus, .select-button:focus { outline: none; }
.select-input input, .select-button { width: 100%; padding: 0 2rem 0 0.6rem; box-sizing: border-box; }
.select-button {
  height: var(--control-height);
  border: 1px solid #bbb;
  border-radius: 4px;
  background: #fff;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chevron {
  position: absolute; right: 0; top: 0; height: 100%; width: 2rem;
  display: flex; align-items: center; justify-content: center;
  border: none; background: none; color: #555; cursor: pointer; outline: none;
}
.spinner {
  width: 14px; height: 14px; border-radius: 50%;
  border: 2px solid #ccc; border-top-color: #555;
  animation: select-spin 0.7s linear infinite;
}
@keyframes select-spin { to { transform: rotate(360deg); } }
.options {
  position: absolute;
  top: calc(100% + 2px);
  left: 0;
  right: 0;
  z-index: 10;
  list-style: none;
  margin: 0;
  padding: 0.25rem 0;
  max-height: calc(5 * 2rem + 0.5rem);
  overflow-y: auto;
  background: #fff;
  border: 1px solid #bbb;
  border-radius: 4px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
}
.options button {
  display: block;
  width: 100%;
  height: 2rem;
  padding: 0 0.6rem;
  border: none;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}
.options button:hover { background: var(--primary-background-color-light); }
.options button.selected { font-weight: bold; }
</style>
