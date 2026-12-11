<script setup lang="ts">
import type { JenkinsQueuedItem, JenkinsRunningItem } from '#app/api/JenkinsApi.ts';
import { activity, setActivity } from '#app/composables/useActivity.ts';
import { onActivityChanged } from '#app/composables/useActivitySignal.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { useDismiss } from '#app/composables/useDismiss.ts';
import { usePolling } from '#app/composables/usePolling.ts';
import { itemRoute } from '#app/routing/itemRoutes.ts';
import { errorMessage } from '#app/utils/errors.ts';
import { formatDuration } from '#app/utils/format.ts';
import { computed, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import { useRouter } from 'vue-router';

/**
 * Header menu showing what Jenkins is doing right now:
 * running builds, multibranch/organization scans and the build queue.
 */
const jenkins = useJenkinsApi();
const router = useRouter();

const ACTIVE_POLL_MS = 5000;
const IDLE_POLL_MS = 10000;
/** After something was started: quick refreshes, as Jenkins needs a moment to move it from the queue to an executor */
const AFTER_CHANGE_DELAYS_MS = [500, 2000];

// Shared with the views, which refresh when something of their jobs changes
const running = activity.running;
const queued = activity.queued;
const isLoaded = activity.isLoaded;
const error = ref<string | null>(null);
const isOpen = ref(false);
const now = ref(Date.now());

const menuElement = useTemplateRef<HTMLElement>('menu');

let clockTimer: ReturnType<typeof setInterval> | undefined;
let quickRefreshes: number[] = [];

const activeCount = computed(() => running.value.length + queued.value.length);

async function refresh() {
  try {
    setActivity(await jenkins.getActivity());
    error.value = null;
  } catch (err) {
    error.value = errorMessage(err);
    if (!isLoaded.value) setActivity({ running: [], queued: [] });
  }
}

// Poll faster while something happens or the user is looking
const polling = usePolling(
  refresh,
  () => quickRefreshes.shift() ?? (activeCount.value > 0 || isOpen.value ? ACTIVE_POLL_MS : IDLE_POLL_MS),
  { immediate: true }
);

// Something was started from this app: refresh soon
onActivityChanged(() => {
  quickRefreshes = [...AFTER_CHANGE_DELAYS_MS];
  polling.schedule();
});

function toggle() {
  isOpen.value = !isOpen.value;
}

function close() {
  isOpen.value = false;
}

watch(isOpen, (open) => {
  if (open) {
    polling.refresh();
    now.value = Date.now();
    clockTimer = setInterval(() => (now.value = Date.now()), 1000);
  } else {
    clearInterval(clockTimer);
  }
});

useDismiss(menuElement, () => isOpen.value, close);

onUnmounted(() => clearInterval(clockTimer));

function elapsed(since?: number): string {
  return since ? formatDuration(Math.max(0, now.value - since)) : '';
}

/** Progress in percent from Jenkins, or estimated from the duration of previous builds */
function progressOf(item: JenkinsRunningItem): number | null {
  if (item.progress >= 0) return item.progress;
  if (item.timestamp && item.estimatedDuration && item.estimatedDuration > 0) {
    return Math.min(99, Math.round(((now.value - item.timestamp) / item.estimatedDuration) * 100));
  }
  return null;
}

/** Opens the matching page in this app; falls back to Jenkins for items without a page */
function open(item: JenkinsRunningItem | JenkinsQueuedItem, kind: 'build' | 'scan') {
  close();

  // Builds open their job; branch indexing belongs to a multibranch project, which has a page here
  if (item.jobFullName && (kind === 'build' || item.url.includes('/indexing/'))) {
    router.push(itemRoute(item.jobFullName));
  } else {
    window.open(item.url, '_blank', 'noopener');
  }
}

function consoleUrl(item: JenkinsRunningItem): string {
  return item.url + 'console';
}
</script>

<template>
  <div ref="menu" class="activity-menu">
    <button type="button" class="header-button activity-button" :class="{ active: running.length > 0, open: isOpen }" @click="toggle"
            :title="activeCount ? `${running.length} running, ${queued.length} queued` : 'Nothing running'"
            aria-haspopup="true" :aria-expanded="isOpen" aria-label="Current activity">
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
        <path d="M2 10h3.5l2-5.5 4 11 2-5.5H18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span v-if="activeCount > 0" class="badge">{{ activeCount }}</span>
    </button>

    <div v-if="isOpen" class="header-dropdown dropdown" role="menu">
      <div v-if="error" class="dropdown-error">Failed to load activity: {{ error }}</div>
      <div v-else-if="!isLoaded" class="dropdown-empty">Loading...</div>
      <div v-else-if="activeCount === 0" class="dropdown-empty">Nothing running or queued.</div>

      <template v-else>
        <section v-if="running.length">
          <h4>Running <span class="count">{{ running.length }}</span></h4>
          <ul>
            <li v-for="item in running" :key="item.url" class="activity-item" role="menuitem" tabindex="0"
                @click="open(item, item.kind)" @keydown.enter="open(item, item.kind)">
              <div class="item-main">
                <span class="kind" :class="'kind-' + item.kind">{{ item.kind === 'scan' ? 'Scan' : 'Build' }}</span>
                <span class="item-name" :title="item.displayName">{{ item.displayName }}</span>
                <a class="console-link" :href="consoleUrl(item)" target="_blank" rel="noopener" title="Console in Jenkins" @click.stop>
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 4l3 3-3 3M8 11h5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
                </a>
              </div>
              <div class="item-meta">
                <span>{{ elapsed(item.timestamp) }}</span>
                <span v-if="item.estimatedDuration && item.estimatedDuration > 0" class="muted">
                  of ~{{ formatDuration(item.estimatedDuration) }}
                </span>
              </div>
              <div v-if="progressOf(item) !== null" class="progress"><div class="progress-bar" :style="{ width: progressOf(item) + '%' }"></div></div>
              <div v-else class="progress indeterminate"><div class="progress-bar"></div></div>
            </li>
          </ul>
        </section>

        <section v-if="queued.length">
          <h4>Queued <span class="count">{{ queued.length }}</span></h4>
          <ul>
            <li v-for="item in queued" :key="item.id" class="activity-item" role="menuitem" tabindex="0"
                @click="open(item, 'build')" @keydown.enter="open(item, 'build')">
              <div class="item-main">
                <span class="kind kind-queued">{{ item.stuck ? 'Stuck' : 'Queued' }}</span>
                <span class="item-name" :title="item.displayName">{{ item.displayName }}</span>
              </div>
              <div class="item-meta">
                <span>waiting {{ elapsed(item.inQueueSince) }}</span>
                <span v-if="item.why" class="muted why" :title="item.why">· {{ item.why }}</span>
              </div>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </div>
</template>

<style scoped>
.activity-menu {
  position: relative;
}

.activity-button {
  position: relative;
}

/* Something is running: let the pulse line breathe */
.activity-button.active svg {
  animation: activity-pulse 1.4s ease-in-out infinite;
}

@keyframes activity-pulse {
  50% { opacity: 0.35; }
}

.badge {
  position: absolute;
  top: -2px;
  right: -4px;
  min-width: 1rem;
  height: 1rem;
  padding: 0 0.25rem;
  box-sizing: border-box;
  border-radius: 0.5rem;
  /* Inverted header colors */
  background: var(--header-text-color);
  color: var(--primary-color);
  /* Separates the badge from the icon underneath */
  box-shadow: 0 0 0 2px var(--primary-color);
  font-size: 0.7rem;
  font-weight: 600;
  line-height: 1rem;
  text-align: center;
}

.dropdown {
  width: 26rem;
  max-height: 70vh;
  overflow-y: auto;
}

h4 {
  margin: 0;
  padding: 0.5rem 0.75rem 0.3rem;
  font-size: 0.8rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #666;
}

.count {
  color: #999;
  font-weight: normal;
}

ul {
  list-style: none;
  margin: 0;
  padding: 0;
}

.activity-item {
  padding: 0.45rem 0.75rem;
  border-top: 1px solid #eee;
  cursor: pointer;
}

.activity-item:hover,
.activity-item:focus-visible {
  outline: none;
  background: var(--primary-background-color);
}

.item-main {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.item-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.kind {
  flex-shrink: 0;
  font-size: 0.7rem;
  font-weight: 600;
  padding: 0.05rem 0.4rem;
  border-radius: 0.6rem;
  text-transform: uppercase;
}

.kind-build { background: #e3f2fd; color: var(--color-link); }
.kind-scan { background: #f3e5f5; color: #6a1b9a; }
.kind-queued { background: #eee; color: #616161; }

.console-link {
  flex-shrink: 0;
  display: flex;
  color: #888;
  padding: 2px;
  border-radius: 3px;
}

.console-link:hover {
  color: var(--color-link);
  background: rgba(0, 0, 0, 0.06);
}

.item-meta {
  display: flex;
  gap: 0.35rem;
  margin-top: 0.15rem;
  font-size: 0.8rem;
  color: #555;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
}

.why {
  overflow: hidden;
  text-overflow: ellipsis;
}

.progress {
  height: 3px;
  margin-top: 0.3rem;
  background: #e3f2fd;
  border-radius: 2px;
  overflow: hidden;
}

.progress-bar {
  height: 100%;
  background: var(--color-link);
  transition: width 1s linear;
}

.progress.indeterminate .progress-bar {
  width: 30%;
  animation: indeterminate 1.2s ease-in-out infinite;
}

@keyframes indeterminate {
  from { transform: translateX(-100%); }
  to { transform: translateX(350%); }
}

.dropdown-empty {
  padding: 1rem;
  color: #777;
  text-align: center;
}

.dropdown-error {
  padding: 1rem;
  color: var(--color-error);
  text-align: center;
}
</style>
