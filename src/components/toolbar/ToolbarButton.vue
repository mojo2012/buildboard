<script setup lang="ts">
import ToolbarIconSvg from '#app/components/toolbar/ToolbarIconSvg.vue';
import type { ToolbarAction } from '#app/components/toolbar/types.ts';

/** One action of a Toolbar as button (or as link styled as button, for href) */
defineProps<{
  action: ToolbarAction;
}>();
</script>

<template>
  <a v-if="action.href" class="btn toolbar-link" :href="action.href" target="_blank" rel="noopener" :title="action.title">
    <ToolbarIconSvg v-if="action.icon && action.icon !== 'external'" :icon="action.icon" :spinning="action.busy" />
    {{ action.label }}
    <ToolbarIconSvg icon="external" />
  </a>
  <button v-else type="button" class="btn" :class="{ 'btn-primary': action.primary }" :disabled="action.disabled"
          :title="action.title" @click="action.onClick?.()">
    <ToolbarIconSvg v-if="action.icon" :icon="action.icon" :spinning="action.busy" />
    {{ action.label }}
  </button>
</template>

<style scoped>
/* Like the other buttons, not like a link */
.toolbar-link {
  color: inherit;
  font-weight: normal;
}

.toolbar-link:hover {
  text-decoration: none;
}
</style>
