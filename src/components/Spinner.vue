<template>
  <span
    class="spinner"
    :style="spinnerStyle"
    role="status"
    :aria-label="ariaLabel"
  >
    <span class="visually-hidden">{{ ariaLabel }}</span>
  </span>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  size: { type: [Number, String], default: 24 },      // px or CSS size string
  color: { type: String, default: 'currentColor' },   // CSS color
  thickness: { type: Number, default: 2 },            // border thickness in px
  ariaLabel: { type: String, default: 'Loading...' },
})

const toPx = v => (typeof v === 'number' ? `${v}px` : v)

const spinnerStyle = computed(() => ({
  width: toPx(props.size),
  height: toPx(props.size),
  color: props.color,
  '--spinner-border-width': `${props.thickness}px`,
}))
</script>

<style scoped>
.spinner {
  display: inline-block;
  box-sizing: border-box;
  border-radius: 50%;

  /* border uses color variables:
     - track: semi-transparent neutral
     - head: currentColor (set from inline style) */
  border-style: solid;
  border-width: var(--spinner-border-width, 2px);
  border-color: rgba(0, 0, 0, 0.15);
  border-top-color: currentColor;

  animation: spinner-rotate 0.75s linear infinite;
}

/* accessibility: hide the text visually but keep for screen readers */
.visually-hidden {
  position: absolute !important;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* spin animation */
@keyframes spinner-rotate {
  to { transform: rotate(360deg); }
}
</style>
