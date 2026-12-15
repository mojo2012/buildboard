<template>
  <div ref="root" class="select-input">
    <input v-if="editable" :id="id" type="text" :disabled="disabled || loading" :placeholder="placeholder" :value="model" autocomplete="off"
           @input="onInput($event)"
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

<script lang="ts" src="./SelectInput.ts"></script>

<style scoped src="./SelectInput.css"></style>
