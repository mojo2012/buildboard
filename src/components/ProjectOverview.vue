<script setup lang="ts">
import type { JenkinsBranchSummary, JenkinsItemBase, JenkinsScanStatus } from '#app/api/JenkinsApi.ts';
import BranchStatusIcon from '#app/components/BranchStatusIcon.vue';
import ResultBadge from '#app/components/ResultBadge.vue';
import Spinner from '#app/components/Spinner.vue';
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

async function loadBranches() {
  try {
    branches.value = await jenkins.getBranches(props.project.fullName);
    error.value = null;
  } catch (err) {
    error.value = errorMessage(err);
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
    <div class="toolbar">
      <button type="button" class="btn btn-primary" :disabled="scan?.running" @click="startScan">
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" :class="{ spinning: scan?.running }">
          <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        {{ scan?.running ? 'Scanning...' : 'Scan Multibranch Pipeline' }}
      </button>
      <button type="button" class="btn" :disabled="isRefreshing" @click="refresh">Refresh</button>

      <span class="scan-info">
        <span v-if="scan?.running">Branch indexing is running</span>
        <span v-else-if="scan?.startedAt">
          Last scan
          <span :title="formatDateTime(scan.startedAt)">{{ formatRelativeTime(scan.startedAt) }}</span><!--
          --><template v-if="scan.duration"> · took {{ scan.duration }}</template><!--
          --><template v-if="scan.result"> · <span :class="scan.result === 'SUCCESS' ? 'text-success' : 'text-error'">{{ scan.result }}</span></template>
        </span>
        <a :href="project.url + 'indexing/console'" target="_blank" rel="noopener">Scan log</a>
      </span>

      <span v-if="message" class="toolbar-message" :class="'text-' + message.type">{{ message.text }}</span>
    </div>

    <div v-if="isLoading" class="view-loading"><Spinner /></div>
    <div v-else-if="error" class="overview-error">Failed to load branches: {{ error }}</div>
    <p v-else-if="!branches.length" class="overview-empty">No branches found. Run a scan to discover branches.</p>

    <ul v-else class="branch-list">
      <li class="branch-header">
        <div>Branch</div>
        <div>Status</div>
        <div>Last build</div>
        <div>Duration</div>
        <div class="col-right">Started</div>
        <div>Actions</div>
      </li>
      <li v-for="branch in sortedBranches" :key="branch.name" class="branch-row" :class="{ disabled: !branch.buildable }"
          @click="openBranch(branch)">
        <div class="branch-name">
          <BranchStatusIcon :name="branch.name" :color="branch.color" />
          <span :title="branch.displayName">{{ branch.displayName }}</span>
        </div>
        <div>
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

.toolbar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid #ddd;
}

.scan-info {
  margin-left: auto;
  display: flex;
  gap: 0.75rem;
  align-items: center;
  color: #666;
  font-size: 0.9rem;
}

.scan-info a {
  color: var(--color-link);
  text-decoration: none;
}

.scan-info a:hover {
  text-decoration: underline;
}


.toolbar-message {
  flex-basis: 100%;
  font-size: 0.9rem;
}


.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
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
  padding: 0.5rem 0.25rem;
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
