<script setup lang="ts">
import type { ToolbarIcon } from '#app/components/toolbar/types.ts';

/** Icons of toolbar actions */
defineProps<{
  icon: ToolbarIcon;
  spinning?: boolean;
}>();
</script>

<template>
  <svg v-if="icon === 'play'" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 2.5v11l9-5.5z" fill="currentColor" /></svg>
  <svg v-else-if="icon === 'refresh'" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" :class="{ spinning }">
    <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
  <svg v-else-if="icon === 'external'" class="external-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
    <path d="M9 3h4v4M13 3L7.5 8.5M11.5 9.5V13h-8.5V4.5H6.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
</template>

<style scoped>
.external-icon {
  color: #888;
}
</style>
