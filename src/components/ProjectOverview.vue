<script setup lang="ts">
import type { JenkinsBranchSummary, JenkinsBuild, JenkinsItemBase, JenkinsScanStatus } from '#app/api/JenkinsApi.ts';
import BranchStatusIcon from '#app/components/BranchStatusIcon.vue';
import ResultBadge from '#app/components/ResultBadge.vue';
import Spinner from '#app/components/Spinner.vue';
import Toolbar from '#app/components/toolbar/Toolbar.vue';
import type { ToolbarAction } from '#app/components/toolbar/types.ts';
import { watchJobActivity } from '#app/composables/useActivity.ts';
import { notifyActivityChanged } from '#app/composables/useActivitySignal.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { usePolling } from '#app/composables/usePolling.ts';
import { itemRoute } from '#app/routing/itemRoutes.ts';
import { buildDuration, isWaitingForInput, startedBy } from '#app/utils/builds.ts';
import { errorMessage } from '#app/utils/errors.ts';
import { formatDateTime, formatRelativeTime } from '#app/utils/format.ts';
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

/**
 * Overview of a multibranch project: actions (scan) and all branches with their last build.
 */
const props = defineProps<{
  project: JenkinsItemBase;
}>();

const jenkins = useJenkinsApi();
const router = useRouter();

const SCAN_POLL_MS = 3000;
const BUILD_POLL_MS = 5000;
/** Time Jenkins needs to queue a started build or scan before polling makes sense */
const START_DELAY_MS = 1500;

const branches = ref<JenkinsBranchSummary[]>([]);
const scan = ref<JenkinsScanStatus | null>(null);
const isLoading = ref(true);
const isRefreshing = ref(false);
const error = ref<string | null>(null);
const message = ref<{ type: 'success' | 'error'; text: string } | null>(null);
const startingBranch = ref<string | null>(null);
/** Something was just started, so the next refresh is due soon */
let startedSomething = false;

/** Most recently built branches first; branches without builds at the end */
const sortedBranches = computed(() =>
  [...branches.value].sort((a, b) => (b.lastBuild?.timestamp ?? 0) - (a.lastBuild?.timestamp ?? 0))
);

// Ignores responses overtaken by a later request (e.g. a refresh while a poll is running)
let branchRequestId = 0;

async function loadBranches() {
  const id = ++branchRequestId;
  try {
    const result = await jenkins.getBranches(props.project.fullName);
    if (id !== branchRequestId) return;
    branches.value = result;
    error.value = null;
  } catch (err) {
    if (id === branchRequestId) error.value = errorMessage(err);
  }
}

async function loadScanStatus() {
  const wasRunning = scan.value?.running ?? false;
  try {
    scan.value = await jenkins.getScanStatus(props.project.fullName);
  } catch {
    // The scan status is informative only
  }
  // A finished scan may have added or removed branches
  if (wasRunning && !scan.value?.running) branchPolling.refresh();
}

// Keep status and durations of running builds current
const branchPolling = usePolling(loadBranches, () => {
  if (startedSomething) {
    startedSomething = false;
    return START_DELAY_MS;
  }
  return branches.value.some(b => b.lastBuild?.building) ? BUILD_POLL_MS : null;
});

const scanPolling = usePolling(loadScanStatus, () => (scan.value?.running ? SCAN_POLL_MS : null));

// Builds of the branches and scans of the project started or finished elsewhere
watchJobActivity(
  name => name === props.project.fullName || name.startsWith(props.project.fullName + '/'),
  () => {
    branchPolling.refresh();
    scanPolling.refresh();
  }
);

async function refresh() {
  isRefreshing.value = true;
  await Promise.all([branchPolling.refresh(), scanPolling.refresh()]);
  isRefreshing.value = false;
}

async function startScan() {
  message.value = null;
  try {
    await jenkins.scanMultibranchProject(props.project.fullName);
    // Shown as running right away; its log is read once Jenkins started it
    scan.value = { ...scan.value, running: true };
    scanPolling.schedule();
    notifyActivityChanged();
  } catch (err) {
    message.value = { type: 'error', text: `Failed to start scan: ${errorMessage(err)}` };
  }
}

const actions = computed<ToolbarAction[]>(() => [
  {
    id: 'scan', label: scan.value?.running ? 'Scanning...' : 'Scan Multibranch Pipeline', icon: 'refresh', primary: true,
    busy: scan.value?.running, disabled: scan.value?.running, onClick: startScan,
  },
  { id: 'refresh', label: 'Refresh', disabled: isRefreshing.value, onClick: refresh },
  { id: 'jenkins', label: 'Open in Jenkins', href: props.project.url, end: true },
]);

/** The last scan is listed above the branches (as long as there is one) */
const showScanRow = computed(() => !!(scan.value?.running || scan.value?.startedAt));

function openScanLog() {
  window.open(props.project.url + 'indexing/console', '_blank', 'noopener');
}

/** Builds without parameters start right away; otherwise the branch page with its start form opens */
async function buildBranch(branch: JenkinsBranchSummary) {
  if (branch.hasParameters) {
    router.push(itemRoute(branch.fullName, { start: '1' }));
    return;
  }

  startingBranch.value = branch.name;
  message.value = null;
  try {
    await jenkins.startBuild(branch.fullName);
    message.value = { type: 'success', text: `Build of ${branch.displayName} scheduled.` };
    notifyActivityChanged();
    startedSomething = true;
    branchPolling.schedule();
  } catch (err) {
    message.value = { type: 'error', text: `Failed to start build: ${errorMessage(err)}` };
  } finally {
    startingBranch.value = null;
  }
}

function openBranch(branch: JenkinsBranchSummary) {
  router.push(itemRoute(branch.fullName));
}

onMounted(async () => {
  await refresh();
  isLoading.value = false;
});
</script>

<template>
  <div class="project-overview">
    <Toolbar :actions="actions" class="overview-toolbar" />
    <div v-if="message" class="toolbar-message" :class="'text-' + message.type">{{ message.text }}</div>

    <div v-if="isLoading" class="view-loading"><Spinner /></div>
    <div v-else-if="error" class="overview-error">Failed to load branches: {{ error }}</div>
    <p v-else-if="!branches.length" class="overview-empty">No branches found. Run a scan to discover branches.</p>

    <ul v-else class="branch-list">
      <li class="branch-header">
        <div>Branch</div>
        <div>Status</div>
        <div class="build-number">Last build</div>
        <div class="duration">Duration</div>
        <div class="col-right">Started</div>
        <div>Actions</div>
      </li>
      <!-- The last branch indexing (scan of the repository), always on top -->
      <li v-if="showScanRow && scan" class="branch-row scan-row" title="Branch indexing: open its log in Jenkins" @click="openScanLog">
        <div class="branch-name">
          <svg class="scan-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" :class="{ spinning: scan.running }">
            <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span>Branch indexing</span>
        </div>
        <div class="branch-status">
          <ResultBadge :building="scan.running" :result="(scan.result as JenkinsBuild['result']) ?? null" :label="scan.running ? 'SCANNING' : undefined" />
        </div>
        <div class="scan-log">
          <a :href="project.url + 'indexing/console'" target="_blank" rel="noopener" @click.stop>Log</a>
        </div>
        <div class="duration">{{ scan.running ? '' : scan.duration }}</div>
        <div class="col-right started">
          <span v-if="scan.startedAt" :title="formatDateTime(scan.startedAt)">{{ formatRelativeTime(scan.startedAt) }}</span>
        </div>
        <div class="actions">
          <button type="button" class="action-btn" :disabled="scan.running" title="Scan now" @click.stop="startScan">
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </div>
      </li>
      <li v-for="branch in sortedBranches" :key="branch.name" class="branch-row" :class="{ disabled: !branch.buildable }"
          @click="openBranch(branch)">
        <div class="branch-name">
          <BranchStatusIcon :name="branch.name" :color="branch.color" />
          <span :title="branch.displayName">{{ branch.displayName }}</span>
        </div>
        <div class="branch-status">
          <ResultBadge v-if="!branch.buildable" label="DISABLED" />
          <ResultBadge v-else-if="!branch.lastBuild" label="NO BUILDS" />
          <ResultBadge v-else :result="branch.lastBuild.result" :building="branch.lastBuild.building"
                       :waiting-for-input="isWaitingForInput(branch.lastBuild)" />
        </div>
        <div class="build-number">
          <a v-if="branch.lastBuild" :href="branch.lastBuild.url" target="_blank" rel="noopener" @click.stop>#{{ branch.lastBuild.number }}</a>
        </div>
        <div class="duration">
          <span v-if="branch.lastBuild">{{ branch.lastBuild.building ? '~ ' : '' }}{{ buildDuration(branch.lastBuild) }}</span>
        </div>
        <div class="col-right started">
          <span v-if="branch.lastBuild" :title="formatDateTime(branch.lastBuild.timestamp) + ' · ' + (startedBy(branch.lastBuild) || '—')">
            {{ formatRelativeTime(branch.lastBuild.timestamp) }}
          </span>
        </div>
        <div class="actions">
          <button type="button" class="action-btn" :disabled="!branch.buildable || startingBranch === branch.name"
                  :title="branch.hasParameters ? 'Build with parameters (opens the branch)' : 'Build now'"
                  @click.stop="buildBranch(branch)">
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4.5 2.5v11l9-5.5z" fill="currentColor" /></svg>
            <span v-if="branch.hasParameters" class="params-hint">…</span>
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.project-overview {
  flex: 1;
  display: flex;
  flex-direction: column;
}






.overview-toolbar {
  padding-bottom: 0.75rem;
  border-bottom: 1px solid #ddd;
}

.toolbar-message {
  padding: 0.4rem 0;
  font-size: 0.9rem;
}

.branch-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.branch-header,
.branch-row {
  display: grid;
  grid-template-columns: minmax(12rem, 1fr) 9em 6em 7em 7em 4em;
  column-gap: 1rem;
  align-items: center;
  padding: 0.5rem;
  border-bottom: 1px solid #ddd;
}

.branch-header {
  font-weight: 600;
  color: #333;
}

.branch-row {
  cursor: pointer;
}

.branch-row:hover {
  background: var(--primary-background-color-light);
}

.branch-row.disabled {
  color: #999;
}

/* The scan: told apart from the branches by its tinted background and the italic label */
.scan-row {
  background: #f6f6f6;
  color: #555;
}

.scan-row .branch-name span {
  font-style: italic;
}

.scan-icon {
  flex-shrink: 0;
  color: #777;
}

.scan-log a {
  font-size: 0.9rem;
}

.branch-name {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.branch-name span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.build-number {
  font-family: monospace;
  font-weight: bold;
}

.build-number a {
  color: var(--color-link);
  text-decoration: none;
}

.build-number a:hover {
  text-decoration: underline;
}

.duration {
  font-variant-numeric: tabular-nums;
}

.col-right {
  text-align: right;
}

.started {
  color: #555;
  font-size: 0.96em;
}

.action-btn {
  background: none;
  border: none;
  cursor: pointer;
  padding: 0.25rem;
  display: inline-flex;
  align-items: center;
  color: #666;
}

.action-btn:hover:not(:disabled) {
  color: #2e7d32;
}

.action-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.params-hint {
  font-size: 0.8rem;
  margin-left: -2px;
}

/* Narrow content: drop low-priority columns first, right to left */
@container (max-width: 1100px) {
  .branch-header, .branch-row { grid-template-columns: minmax(12rem, 1fr) 9em 6em 7em 4em; }
  .duration { display: none; }
}
@container (max-width: 950px) {
  .branch-header, .branch-row { grid-template-columns: minmax(12rem, 1fr) 9em 7em 4em; }
  .build-number, .scan-log { display: none; }
}

/*
 * Mobile: stacked rows instead of wide columns (no horizontal scrolling).
 * One line per branch: name (ellipsis), status badge, age, action.
 */
@media (max-width: 880px) {
  .branch-header {
    display: none;
  }

  /* Same column widths as the build list, so badges sit at the same x in every list */
  .branch-row {
    grid-template-columns: minmax(0, 1fr) auto 4.75rem 2rem;
    grid-template-areas: "name status started actions";
    column-gap: 0.5rem;
    row-gap: 0.25rem;
    padding-inline: 0.25rem;
  }

  .branch-name { grid-area: name; }
  .branch-status { grid-area: status; display: flex; align-items: center; justify-content: flex-end; }
  .build-number { grid-area: number; }
  .scan-log { grid-area: number; }
  .duration { grid-area: duration; }
  .started { grid-area: started; }
  .actions { grid-area: actions; display: flex; justify-content: center; }

  /* No build number or duration on mobile; the age sits left of the action */
  .build-number,
  .duration,
  .scan-log {
    display: none;
  }

  .started {
    color: #666;
    font-size: 0.9em;
    align-self: center;
  }
}

.overview-error {
  color: var(--color-error);
  text-align: center;
  padding: 1rem;
}

.overview-empty {
  color: #777;
  text-align: center;
  padding: 1rem;
}
</style>
