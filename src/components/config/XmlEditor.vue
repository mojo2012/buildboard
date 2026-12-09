<script setup lang="ts">
import { errorMessage } from '#app/utils/errors.ts';
import { parseConfigXml } from '#app/config/xml.ts';
import { computed } from 'vue';

const xml = defineModel<string>({ required: true });

const parseError = computed(() => {
  try {
    parseConfigXml(xml.value);
    return null;
  } catch (err) {
    return errorMessage(err);
  }
});
</script>

<template>
  <div class="xml-editor">
    <p class="xml-hint">
      The complete configuration as stored by Jenkins. Every setting, including plugin specific ones, can be changed here.
    </p>
    <textarea v-model="xml" class="xml-textarea" :class="{ invalid: parseError }" spellcheck="false" wrap="off"></textarea>
    <div v-if="parseError" class="xml-error">Invalid XML: {{ parseError }}</div>
  </div>
</template>

<style scoped>
.xml-hint {
  margin: 0 0 0.5rem;
  color: #666;
  font-size: 0.9rem;
}

.xml-textarea {
  width: 100%;
  min-height: 60vh;
  box-sizing: border-box;
  font-family: monospace, monospace;
  font-size: 0.85rem;
  line-height: 1.4;
  padding: 0.5rem 0.75rem;
  border: 1px solid #bbb;
  border-radius: 4px;
  resize: vertical;
  tab-size: 2;
}

.xml-textarea.invalid {
  border-color: var(--color-error);
  outline-color: var(--color-error);
}

.xml-error {
  color: var(--color-error);
  text-align: center;
  white-space: pre-wrap;
  padding: 0.5rem 0;
}
</style>
