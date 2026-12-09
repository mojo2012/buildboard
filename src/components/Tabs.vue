<script setup lang="ts">
import { ref, watch } from 'vue';

export interface TabDefinition {
  id: string;
  label: string;
}

const props = defineProps<{
  tabs: TabDefinition[];
}>();

// Active tab id; defaults to the first tab
const activeTab = defineModel<string>({ default: '' });

if (!activeTab.value && props.tabs.length > 0) {
  activeTab.value = props.tabs[0].id;
}

// Tabs are mounted lazily on first activation and then kept alive (v-show),
// so their state (e.g. a running log stream) survives switching tabs.
const visitedTabs = ref(new Set<string>([activeTab.value]));

watch(activeTab, (id) => visitedTabs.value.add(id));
</script>

<template>
  <div class="tabs">
    <div class="tab-bar" role="tablist">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        role="tab"
        class="tab-button"
        :class="{ active: tab.id === activeTab }"
        :aria-selected="tab.id === activeTab"
        @click="activeTab = tab.id"
      >
        {{ tab.label }}
      </button>
    </div>

    <template v-for="tab in tabs" :key="tab.id">
      <div v-if="visitedTabs.has(tab.id)" v-show="tab.id === activeTab" class="tab-panel" role="tabpanel">
        <slot :name="tab.id"></slot>
      </div>
    </template>
  </div>
</template>

<style scoped>
.tab-bar {
  display: flex;
  gap: 0.25rem;
  border-bottom: 1px solid #ccc;
}

.tab-button {
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  padding: 0.4rem 0.9rem;
  cursor: pointer;
  font: inherit;
  color: #555;
}

.tab-button:hover {
  color: #222;
}

.tab-button.active {
  color: #222;
  border-bottom-color: var(--primary-color);
}

.tab-panel {
  padding: 0.75rem 0;
  text-align: left;
}
</style>
