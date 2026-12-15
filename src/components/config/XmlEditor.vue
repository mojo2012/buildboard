<template>
  <div class="xml-editor">
    <p class="xml-hint">
      The complete configuration as stored by Jenkins. Every setting, including plugin specific ones, can be changed here.
    </p>
    <textarea v-model="xml" class="xml-textarea" :class="{ invalid: parseError }" spellcheck="false" wrap="off"></textarea>
    <div v-if="parseError" class="xml-error">Invalid XML: {{ parseError }}</div>
  </div>
</template>

<script lang="ts" src="./XmlEditor.ts"></script>

<style scoped src="./XmlEditor.css"></style>
