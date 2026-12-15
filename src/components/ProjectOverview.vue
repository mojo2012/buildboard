<script setup lang="ts">
import type { JenkinsBranchSummary, JenkinsBuild, JenkinsScanStatus } from '#app/api/JenkinsApi.ts';
import BranchStatusIcon from '#app/components/BranchStatusIcon.vue';
import ResultBadge from '#app/components/ResultBadge.vue';
import Spinner from '#app/components/Spinner.vue';
import Toolbar from '#app/components/toolbar/Toolbar.vue';
import type { ToolbarAction } from '#app/components/toolbar/types.ts';
import { buildDuration, isWaitingForInput, startedBy } from '#app/utils/builds.ts';
import { formatDateTime, formatRelativeTime } from '#app/utils/format.ts';
import { computed } from 'vue';

/**
 * Overview of a multibranch project: actions (scan) and all branches with their last build.
 * Generic: ProjectView loads the state (useProjectOverview) and passes it in;
 * clicks are events.
 */
const props = defineProps<{
  /** Jenkins URL of the project ("Open in Jenkins") */
  projectUrl: string;
  /** Jenkins URL of the branch indexing log */
  scanLogUrl: string;
  /** Branches, most recently built first */
  branches: JenkinsBranchSummary[];
  scan: JenkinsScanStatus | null;
  isLoading: boolean;
  isRefreshing: boolean;
  error: string | null;
  message: { type: 'success' | 'error'; text: string } | null;
  /** Name of the branch whose build is being started, if any */
  startingBranch: string | null;
}>();

const emit = defineEmits<{
  scan: [];
  refresh: [];
  openScanLog: [];
  openBranch: [branch: JenkinsBranchSummary];
  buildBranch: [branch: JenkinsBranchSummary];
}>();

const actions = computed<ToolbarAction[]>(() => [
  {
    id: 'scan', label: props.scan?.running ? 'Scanning...' : 'Scan Multibranch Pipeline', icon: 'refresh', primary: true,
    busy: props.scan?.running, disabled: props.scan?.running, onClick: () => emit('scan'),
  },
  { id: 'refresh', label: 'Refresh', disabled: props.isRefreshing, onClick: () => emit('refresh') },
  { id: 'jenkins', label: 'Open in Jenkins', href: props.projectUrl, end: true },
]);

/** The last scan is listed above the branches (as long as there is one) */
const showScanRow = computed(() => !!(props.scan?.running || props.scan?.startedAt));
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
      <li v-if="showScanRow && scan" class="branch-row scan-row" title="Branch indexing: open its log in Jenkins" @click="emit('openScanLog')">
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
          <a :href="scanLogUrl" target="_blank" rel="noopener" @click.stop>Log</a>
        </div>
        <div class="duration">{{ scan.running ? '' : scan.duration }}</div>
        <div class="col-right started">
          <span v-if="scan.startedAt" :title="formatDateTime(scan.startedAt)">{{ formatRelativeTime(scan.startedAt) }}</span>
        </div>
        <div class="actions">
          <button type="button" class="action-btn" :disabled="scan.running" title="Scan now" @click.stop="emit('scan')">
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </div>
      </li>
      <li v-for="branch in branches" :key="branch.name" class="branch-row" :class="{ disabled: !branch.buildable }"
          @click="emit('openBranch', branch)">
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
                  @click.stop="emit('buildBranch', branch)">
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
  grid-template-columns: minmax(0, 1fr) 9em 6em 7em 7em 4.5em;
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
@container (max-width: 800px) {
  .branch-header, .branch-row { grid-template-columns: minmax(0, 1fr) 9em 6em 7em 4.5em; }
  .duration { display: none; }
}
@container (max-width: 650px) {
  .branch-header, .branch-row { grid-template-columns: minmax(0, 1fr) 9em 7em 4.5em; }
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
