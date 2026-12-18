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
          <template v-else-if="action.menu">
            <a v-for="item in action.menu" :key="item.id" :href="item.href" target="_blank" rel="noopener"
               role="menuitem" class="menu-item" :title="item.title" @click="isMenuOpen = false">
              <span class="menu-icon"></span>
              {{ action.label }}: {{ item.label }}
              <ToolbarIconSvg icon="external" />
            </a>
          </template>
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

<script lang="ts" src="./Toolbar.ts"></script>

<style scoped src="./Toolbar.css"></style>
