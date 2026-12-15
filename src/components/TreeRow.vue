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

<script lang="ts" src="./TreeRow.ts"></script>

<style scoped src="./TreeRow.css"></style>
