<script setup lang="ts">
import { errorMessage } from '#app/utils/errors.ts';
import type { JenkinsBuild } from '#app/api/JenkinsApi.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { nextTick, onMounted, onUnmounted, ref, useTemplateRef } from 'vue';

const props = defineProps<{
  build: JenkinsBuild;
}>();

const jenkins = useJenkinsApi();

const output = ref('');
const isLoading = ref(true);
const isStreaming = ref(false);
const error = ref<string | null>(null);
const logElement = useTemplateRef<HTMLPreElement>('log');

let stopStreaming: (() => void) | undefined;

// Strip ANSI escape sequences (e.g. colors from the AnsiColor plugin)
const ANSI_PATTERN = /\x1b\[[0-9;]*[A-Za-z]/g;

function isScrolledToBottom(el: HTMLElement): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight < 20;
}

async function appendOutput(chunk: string) {
  const el = logElement.value;
  // Follow the log only if the user hasn't scrolled up to read something
  const follow = !el || isScrolledToBottom(el);

  output.value += chunk.replace(ANSI_PATTERN, '');
  isLoading.value = false;

  if (follow) {
    await nextTick();
    logElement.value?.scrollTo({ top: logElement.value.scrollHeight });
  }
}

onMounted(() => {
  isStreaming.value = true;
  stopStreaming = jenkins.streamBuildConsoleOutput(props.build, appendOutput, {
    onDone: () => {
      isLoading.value = false;
      isStreaming.value = false;
    },
    onError: (err) => {
      isLoading.value = false;
      isStreaming.value = false;
      error.value = errorMessage(err);
    },
  });
});

onUnmounted(() => stopStreaming?.());
</script>

<template>
  <div class="console-output">
    <div class="console-toolbar">
      <span v-if="isStreaming" class="console-status streaming">● live</span>
      <a :href="build.url + 'console'" target="_blank" rel="noopener">Open in Jenkins</a>
    </div>
    <div v-if="error" class="console-error">Failed to load console output: {{ error }}</div>
    <pre v-else ref="log" class="console-log">{{ isLoading ? 'Loading console log...' : (output || '(empty)') }}</pre>
  </div>
</template>

<style scoped>
.console-toolbar {
  display: flex;
  justify-content: flex-end;
  gap: 1rem;
  font-size: 0.85rem;
  margin-bottom: 0.25rem;
}

.console-toolbar a {
  color: var(--color-link);
  text-decoration: none;
}

.console-toolbar a:hover {
  text-decoration: underline;
}

.console-status.streaming {
  color: var(--color-link);
}

.console-log {
  margin: 0;
  max-height: 400px;
  overflow: auto;
  padding: 0.5rem 0.75rem;
  background: #1e1e1e;
  color: #ddd;
  border-radius: 4px;
  font-family: monospace, monospace;
  font-size: 0.85rem;
  line-height: 1.4;
  white-space: pre-wrap;
  word-break: break-all;
}

.console-error {
  color: var(--color-error);
  text-align: center;
  padding: 0.5rem 0;
}
</style>
