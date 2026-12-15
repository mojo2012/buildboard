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

<script lang="ts" src="./Tabs.ts"></script>

<style scoped src="./Tabs.css"></style>
