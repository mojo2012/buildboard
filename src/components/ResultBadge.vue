<script setup lang="ts">
import type { JenkinsBuild } from '#app/api/JenkinsApi.ts';
import { computed } from 'vue';

/** Colored badge with the status of a build (SUCCESS, FAILURE, IN PROGRESS, NEEDS INPUT, ...) */
const props = defineProps<{
  result?: JenkinsBuild['result'] | null;
  building?: boolean;
  waitingForInput?: boolean;
  /** Waits in the queue, not started yet */
  queued?: boolean;
  /** Cancel was requested, the build hasn't stopped yet */
  cancelling?: boolean;
  /** Overrides the label, e.g. "NO BUILDS" */
  label?: string;
}>();

const cssClass = computed(() => {
  if (props.cancelling) return 'result-cancelling';
  if (props.waitingForInput) return 'result-waiting';
  if (props.queued) return 'result-queued';
  if (props.building) return 'result-building';
  switch (props.result) {
    case 'SUCCESS': return 'result-success';
    case 'FAILURE': return 'result-failure';
    case 'UNSTABLE': return 'result-unstable';
    case 'ABORTED': return 'result-aborted';
    case 'NOT_BUILT': return 'result-notbuilt';
    default: return 'result-unknown';
  }
});

const text = computed(() => {
  if (props.label) return props.label;
  if (props.cancelling) return 'CANCELLING';
  if (props.waitingForInput) return 'NEEDS INPUT';
  if (props.queued) return 'SCHEDULED';
  if (props.building) return 'IN PROGRESS';
  return props.result ?? 'UNKNOWN';
});
</script>

<template>
  <span class="result-badge" :class="cssClass">{{ text }}</span>
</template>

<style scoped>
.result-badge {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  padding: 0.1em 0.4em;
  border-radius: 1em;
  font-size: 0.95em;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-align: center;
  /* Fixed width, so badges line up in a column whatever the label */
  width: 8.75em;
  box-sizing: border-box;
  line-height: 1.4;
  vertical-align: middle;
  white-space: nowrap;
}

.result-success {
  background: #e6f4ea;
  color: var(--color-success);
  border: 1px solid #b7dfc8;
}

.result-failure {
  background: #fde5e5;
  color: var(--color-error);
  border: 1px solid #f6bcbc;
}

.result-unstable {
  background: #fff8e1;
  color: #bfa300;
  border: 1px solid #ffe082;
}

.result-aborted {
  background: #f3e5f5;
  color: #6a1b9a;
  border: 1px solid #ce93d8;
}

.result-waiting {
  background: #fff8e1;
  color: #b26a00;
  border: 1px solid #ffb300;
  animation: waiting-pulse 1.4s ease-in-out infinite;
}

@keyframes waiting-pulse {
  50% { border-color: #ffe082; background: #fffdf3; }
}

.result-notbuilt,
.result-unknown {
  background: #ececec;
  color: #757575;
  border: 1px solid #cccccc;
}

/* Dashed outline of a running build: about to start */
.result-queued {
  background: #f5faff;
  color: var(--color-link);
  border: 1px dashed #90caf9;
}

/* Animated gradient effect for running builds */
.result-building {
  background: linear-gradient(90deg, #e3f2fd 25%, #bbdefb 50%, #e3f2fd 75%);
  background-size: 80px 100%;
  color: var(--color-link);
  border: 1px solid #90caf9;
  animation: progress-loop 1s linear infinite;
}

/* Like aborted, but still moving: the build is being stopped */
.result-cancelling {
  background: linear-gradient(90deg, #f3e5f5 25%, #e1bee7 50%, #f3e5f5 75%);
  background-size: 80px 100%;
  color: #6a1b9a;
  border: 1px solid #ce93d8;
  animation: progress-loop 1s linear infinite;
}

@keyframes progress-loop {
  0% { background-position: 0 0; }
  100% { background-position: 80px 0; }
}
</style>
