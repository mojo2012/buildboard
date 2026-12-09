<script setup lang="ts">
import { decodeName } from '#app/utils/itemNames.ts';
import { computed } from 'vue';

/**
 * Circle in the color of the last build status, with a glyph for the branch type
 * (main, develop, feature, ...). Used in the navigation tree and the branch list.
 */
const props = defineProps<{
  /** Jenkins job name of the branch, e.g. "feature%2FINNO-1118" */
  name: string;
  /** Jenkins status color, e.g. "blue", "red_anime" */
  color?: string;
}>();

type BranchKind = 'main' | 'develop' | 'feature' | 'bugfix' | 'hotfix' | 'release' | 'experimental' | 'other';

const BRANCH_PREFIXES: Array<[RegExp, BranchKind]> = [
  [/^(main|master)$/, 'main'],
  [/^(develop|dev)$/, 'develop'],
  [/^(feature|feat)\//, 'feature'],
  [/^(bugfix|fix|bug)\//, 'bugfix'],
  [/^hotfix\//, 'hotfix'],
  [/^release\//, 'release'],
  [/^(experimental|experiment)\//, 'experimental'],
];

/** Branch job names are URL-encoded by Jenkins ("feature%2FINNO-1118") */
const kind = computed<BranchKind>(() => {
  const name = decodeName(props.name).toLowerCase();

  return BRANCH_PREFIXES.find(([pattern]) => pattern.test(name))?.[1] ?? 'other';
});

/** The "_anime" suffix means a build is currently running */
const statusClasses = computed(() => {
  const color = props.color ?? '';
  const status = {
    blue: 'status-success',
    red: 'status-failure',
    yellow: 'status-unstable',
    aborted: 'status-aborted',
  }[color.replace(/_anime$/, '')] ?? 'status-unknown';

  return color.endsWith('_anime') ? [status, 'status-building'] : [status];
});
</script>

<template>
  <svg class="status-icon" :class="statusClasses" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
    <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.3" />
    <g class="branch-glyph">
      <!-- main / master: star -->
      <path v-if="kind === 'main'" class="fill" d="M8 4.6 L8.91 7.05 L11.52 7.16 L9.47 8.78 L10.17 11.29 L8 9.85 L5.83 11.29 L6.53 8.78 L4.48 7.16 L7.09 7.05Z" />
      <!-- develop: merge fork -->
      <path v-else-if="kind === 'develop'" d="M5.5 4.8 L8 8 L10.5 4.8 M8 8 V11.3" />
      <!-- feature: plus -->
      <path v-else-if="kind === 'feature'" d="M8 5 V11 M5 8 H11" />
      <!-- bugfix: bug -->
      <template v-else-if="kind === 'bugfix'">
        <ellipse class="fill" cx="8" cy="9" rx="2.1" ry="2.6" />
        <path class="fill" d="M6.4 6.9 A1.6 1.5 0 0 1 9.6 6.9 Z" />
        <path stroke-width="0.85" d="M7.3 5.6 L6.6 4.5 M8.7 5.6 L9.4 4.5 M6 7.9 L4.9 7.2 M10 7.9 L11.1 7.2 M5.9 9.3 H4.6 M10.1 9.3 H11.4 M6.2 10.7 L5.1 11.4 M9.8 10.7 L10.9 11.4" />
      </template>
      <!-- hotfix: lightning bolt -->
      <path v-else-if="kind === 'hotfix'" class="fill" d="M9.1 4.3 L5.4 8.9 H7.9 L6.9 11.7 L10.6 7.1 H8.1 Z" />
      <!-- release: tag -->
      <template v-else-if="kind === 'release'">
        <path d="M5 5 H8.3 L11.2 7.9 L7.9 11.2 L5 8.3 Z" />
        <circle class="fill" cx="6.6" cy="6.6" r="0.6" />
      </template>
      <!-- experimental: flask -->
      <path v-else-if="kind === 'experimental'" d="M6.3 4.6 H9.7 M7.1 4.6 V7.2 L5.2 10.6 Q4.9 11.3 5.7 11.3 H10.3 Q11.1 11.3 10.8 10.6 L8.9 7.2 V4.6" />
    </g>
  </svg>
</template>

<style scoped>
.status-icon {
  flex-shrink: 0;
}

/* Glyph drawn in the status color */
.branch-glyph {
  fill: none;
  stroke: currentColor;
  stroke-width: 1.1;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.branch-glyph .fill {
  fill: currentColor;
  stroke: none;
}

/* Colors match the result badges */
.status-success { color: #2e7d32; }
.status-failure { color: var(--color-error); }
.status-unstable { color: #f9a825; }
.status-aborted { color: #6a1b9a; }
.status-unknown { color: #9e9e9e; }

.status-building {
  animation: status-pulse 1.2s ease-in-out infinite;
}

@keyframes status-pulse {
  50% { opacity: 0.3; }
}
</style>
