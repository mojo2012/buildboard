<template>
  <div v-if="action.menu" ref="root" class="toolbar-menu">
    <button type="button" class="btn" :class="{ 'btn-primary': action.primary }" :disabled="action.disabled"
            :title="action.title" aria-haspopup="true" :aria-expanded="isMenuOpen"
            @click="isMenuOpen = !isMenuOpen">
      <ToolbarIconSvg v-if="action.icon" :icon="action.icon" :spinning="action.busy" />
      {{ action.label }}
      <span class="menu-chevron" aria-hidden="true">▾</span>
    </button>
    <ul v-if="isMenuOpen" class="header-dropdown toolbar-dropdown" role="menu">
      <li v-for="item in action.menu" :key="item.id" role="none">
        <a :href="item.href" target="_blank" rel="noopener" role="menuitem" class="menu-item"
           :title="item.title" @click="isMenuOpen = false">
          {{ item.label }}
          <ToolbarIconSvg icon="external" />
        </a>
      </li>
    </ul>
  </div>
  <a v-else-if="action.href" class="btn toolbar-link" :href="action.href" target="_blank" rel="noopener" :title="action.title">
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
