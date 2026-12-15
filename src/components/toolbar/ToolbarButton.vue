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

<script lang="ts" src="./ToolbarButton.ts"></script>

<style scoped src="./ToolbarButton.css"></style>
