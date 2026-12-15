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

<script lang="ts" src="./Spinner.ts"></script>

<style scoped src="./Spinner.css"></style>
