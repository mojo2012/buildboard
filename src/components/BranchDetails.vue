<template>
  <div class="branch-details">
    <ul class="build-list" :class="{ 'with-job': showJob }">
      <li class="build-header">
        <div class="build-expand"></div>
        <div v-if="showJob" class="build-job">Project</div>
        <div class="build-number">#</div>
        <div class="build-result">Status</div>
        <div class="build-duration">Duration</div>
        <div class="build-user">User</div>
        <div class="build-start">Started</div>
        <div class="build-actions">Actions</div>
      </li>
      <li v-for="item in queuedBuilds" :key="'queue-' + item.id" class="build-row queued-row">
        <div class="build-expand"></div>
        <div v-if="showJob" class="build-job">
          <RouterLink :to="itemRoute(item.jobFullName)"><template v-for="(segment, i) in displaySegments(item.jobFullName)" :key="i"><template v-if="i > 0"> › </template><span class="job-segment">{{ segment }}</span></template></RouterLink>
        </div>
        <div class="build-number">—</div>
        <div class="build-result">
          <ResultBadge queued :title="item.why" />
        </div>
        <div class="build-duration" :title="item.why">
          <span class="build-duration-estimate">{{ formatDuration(Date.now() - item.inQueueSince) }}</span>
        </div>
        <div class="build-user">—</div>
        <div class="build-start">
          <span :title="'Scheduled ' + formatDateTime(item.inQueueSince)">{{ formatRelativeTime(item.inQueueSince) }}</span>
        </div>
        <div class="build-actions">
          <div class="action-buttons">
            <span v-if="cancellingQueued?.has(item.id)" class="action-btn action-pending" title="Cancelling…">
              <Spinner :size="14" aria-label="Cancelling" />
            </span>
            <button v-else class="action-btn cancel-btn" @click.prevent="emit('cancelQueued', item)" title="Remove from queue">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">
                <path d="M4 4 L12 12 M12 4 L4 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </svg>
            </button>
          </div>
        </div>
      </li>
      <template v-for="build in builds" :key="build.url">
        <li v-if="build.id != null" class="build-row">
          <div class="build-expand">
            <button class="expand-btn" @click.prevent="toggleExpanded(build)">
              <svg v-if="isExpanded(build)" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="18 15 12 9 6 15"></polyline>
              </svg>
              <svg v-else xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="9 18 15 12 9 6"></polyline>
              </svg>
            </button>
          </div>
          <div v-if="showJob" class="build-job">
            <!-- Long paths wrap between the segments, never inside a name -->
            <RouterLink :to="itemRoute(jobOf(build))"><template v-for="(segment, i) in displaySegments(jobOf(build))" :key="i"><template v-if="i > 0"> › </template><span class="job-segment">{{ segment }}</span></template></RouterLink>
          </div>
          <div class="build-number">
            <a :href="build.url" target="_blank" rel="noopener">#{{ build.number }}</a>
          </div>
          <div class="build-result">
            <ResultBadge :result="build.result" :building="build.building" :waiting-for-input="isWaitingForInput(build)"
                         :cancelling="isStopping(build)" />
          </div>
          <div class="build-duration">
            <span v-if="!build.building">{{ formatDuration(build.duration) }}</span>
            <span v-else class="duration-with-bar">
              <span class="build-duration-estimate">~ {{ formatDuration(build.duration > 0 ? build.duration : (build.estimatedDuration || 0)) }}</span>
            </span>
          </div>
          <div class="build-user" :title="startedBy(build) || undefined">
            <span>{{ startedBy(build) || '—' }}</span>
          </div>
          <div class="build-start">
            <span :title=" formatDateTime(build.timestamp)">{{ formatRelativeTime(build.timestamp) }}</span>
          </div>
          <div class="build-actions">
            <div class="action-buttons">
              <template v-if="pendingActions.has(build.url)">
                <span class="action-btn action-pending" :title="isStopping(build) ? 'Cancelling…' : 'Deleting…'">
                  <Spinner :size="14" :aria-label="isStopping(build) ? 'Cancelling' : 'Deleting'" />
                </span>
                <button v-if="pendingActions.get(build.url)?.escalation === 'terminate'" type="button" class="force-btn"
                        title="The build is still running: abort its running steps right away (post steps may be skipped)"
                        @click="emit('forceStop', build, 'terminate')">
                  Force stop
                </button>
                <button v-else-if="pendingActions.get(build.url)?.escalation === 'kill'" type="button" class="force-btn"
                        title="The build is still running: end it immediately, without any cleanup"
                        @click="confirmKill(build)">
                  Kill
                </button>
              </template>
              <button v-else-if="build.building" class="action-btn cancel-btn" @click.prevent="emit('cancel', build)" title="Cancel build">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">
                  <path d="M4 4 L12 12 M12 4 L4 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                </svg>
              </button>
              <button v-else class="action-btn cancel-btn" @click.prevent="emit('delete', build)" title="Delete build">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">
                  <path d="M2 4h12M6 4V2h4v2m-5 0v10a1 1 0 001 1h4a1 1 0 001-1V4H5z" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
            </div>
          </div>
        </li>
        <li v-if="isExpanded(build)" class="build-log-row">
          <Tabs :tabs="buildTabs" v-model="activeTabs[build.url]">
            <template #details>
              <BuildInfo :build="build" />
            </template>
            <template #console>
              <BuildConsoleOutput :console-url="consoleState(build)?.consoleUrl ?? build.url + 'console'"
                               :console-text-url="consoleState(build)?.consoleTextUrl ?? ''"
                               :build-timestamp="build.timestamp"
                               :raw-output="consoleState(build)?.rawOutput ?? ''"
                               :is-loading="consoleState(build)?.isLoading ?? true"
                               :is-streaming="consoleState(build)?.isStreaming ?? false"
                               :error="consoleState(build)?.error ?? null"
                               :parser="consoleState(build)?.parser"
                               :version="consoleState(build)?.version ?? 0"
                               :flow-node-logs="consoleState(build)?.flowNodeLogs"
                               :flow-node-version="consoleState(build)?.flowNodeVersion ?? 0"
                               :stage-timings="consoleState(build)?.stageTimings ?? []"
                               :now="consoleState(build)?.now ?? 0"
                               @shown="emit('consoleShown', build)"
                               @hidden="emit('consoleHidden', build)"
                               @load-flow-nodes="(windowed, full, minLines) => emit('loadFlowNodes', build, windowed, full, minLines)" />
            </template>
            <template #parameters>
              <BuildParameters :jenkins-input-url="build.url + 'input/'"
                               :error="parameterState(build)?.error ?? null"
                               :is-loaded="parameterState(build)?.isLoaded ?? false"
                               :pending-inputs="parameterState(build)?.pendingInputs ?? []"
                               :input-values="parameterState(build)?.inputValues ?? {}"
                               :busy-input-id="parameterState(build)?.busyInputId ?? null"
                               :show-input-fallback="parameterState(build)?.showInputFallback ?? false"
                               :build-parameters="parameterState(build)?.buildParameters ?? []"
                               :used-input-steps="parameterState(build)?.usedInputSteps ?? false"
                               :description="parameterState(build)?.description ?? null"
                               @shown="emit('parametersShown', build)"
                               @hidden="emit('parametersHidden', build)"
                               @update-input-values="(inputId, values) => emit('updateInputValues', build, inputId, values)"
                               @submit-input="emit('submitInput', build, $event)"
                               @abort-input="emit('abortInput', build, $event)" />
            </template>
          </Tabs>
        </li>
      </template>
    </ul>
  </div>
</template>

<script setup lang="ts">
import type { JenkinsBuild, JenkinsParameterValues, JenkinsPendingInput, JenkinsQueuedItem } from '#app/api/JenkinsApi.ts';
import BuildConsoleOutput from '#app/components/BuildConsoleOutput.vue';
import BuildInfo from '#app/components/BuildInfo.vue';
import BuildParameters from '#app/components/BuildParameters.vue';
import ResultBadge from '#app/components/ResultBadge.vue';
import Spinner from '#app/components/Spinner.vue';
import Tabs, { type TabDefinition } from '#app/components/Tabs.vue';
import type { BuildConsoleState } from '#app/composables/useBuildConsole.ts';
import type { BuildParametersState } from '#app/composables/useBuildParameters.ts';
import { isStopAction, isWaitingForInput, startedBy, type PendingBuildAction } from '#app/utils/builds.ts';
import { formatDateTime, formatDuration, formatRelativeTime } from '#app/utils/format.ts';
import { itemRoute } from '#app/routing/itemRoutes.ts';
import { displaySegments, fullNameFromUrl } from '#app/utils/itemNames.ts';
import { reactive, watch } from 'vue';
import { RouterLink } from 'vue-router';

interface Props {
  /** Builds of the current page */
  builds: JenkinsBuild[]
  /** Actions in progress, by build URL (cancel: until the build has stopped) */
  pendingActions: ReadonlyMap<string, PendingBuildAction>
  /** Builds waiting in the queue, listed first */
  queuedBuilds?: JenkinsQueuedItem[]
  /** Queue ids of waiting builds being removed from the queue */
  cancellingQueued?: ReadonlySet<number>
  /** Shows the job of each build (lists across jobs, e.g. the start page) */
  showJob?: boolean
  /** Parameters panel state by build URL, loaded by the owning view for the panels shown */
  parameterStates: ReadonlyMap<string, BuildParametersState>
  /** Console panel state by build URL, streamed by the owning view for the panels shown */
  consoleStates: ReadonlyMap<string, BuildConsoleState>
}

const props = defineProps<Props>()

const emit = defineEmits<{
  (e: 'cancel', build: JenkinsBuild): void,
  /** Harder stop of a build that didn't react to cancel */
  (e: 'forceStop', build: JenkinsBuild, mode: 'terminate' | 'kill'): void,
  (e: 'delete', build: JenkinsBuild): void,
  (e: 'cancelQueued', item: JenkinsQueuedItem): void,
  /** The build's console panel appeared: stream its log */
  (e: 'consoleShown', build: JenkinsBuild): void,
  /** The build's console panel went away: stop streaming its log */
  (e: 'consoleHidden', build: JenkinsBuild): void,
  /** Load the logs of the flow nodes on screen (windowed blocks only need their ends) */
  (e: 'loadFlowNodes', build: JenkinsBuild, windowed: string[][], full: string[], minLines: number): void,
  /** The build's parameters panel appeared: load and poll its state */
  (e: 'parametersShown', build: JenkinsBuild): void,
  /** The build's parameters panel went away: stop loading and polling its state */
  (e: 'parametersHidden', build: JenkinsBuild): void,
  (e: 'updateInputValues', build: JenkinsBuild, inputId: string, values: JenkinsParameterValues): void,
  (e: 'submitInput', build: JenkinsBuild, input: JenkinsPendingInput): void,
  (e: 'abortInput', build: JenkinsBuild, input: JenkinsPendingInput): void,
}>();

/** A stop (cancel, force stop, kill) was requested and the build hasn't ended yet */
const isStopping = (build: JenkinsBuild): boolean => {
  const pending = props.pendingActions.get(build.url);
  return !!pending && isStopAction(pending.action);
}

function confirmKill(build: JenkinsBuild) {
  if (confirm(`Kill build #${build.number}? It ends immediately, without cleanup (e.g. workspaces, locks, containers may be left behind).`)) {
    emit('forceStop', build, 'kill');
  }
}

/** Console panel state of a build, once the owning view has started streaming it */
const consoleState = (build: JenkinsBuild): BuildConsoleState | undefined =>
  props.consoleStates.get(build.url);

/** Parameters panel state of a build, once the owning view has loaded it */
const parameterState = (build: JenkinsBuild): BuildParametersState | undefined =>
  props.parameterStates.get(build.url);

/** Full name of the build's job, from its URL (…/job/Build/job/app/job/main/12/) */
const jobOf = (build: JenkinsBuild): string => fullNameFromUrl(build.url);

const buildTabs: TabDefinition[] = [
  { id: 'details', label: 'Details' },
  { id: 'console', label: 'Log' },
  { id: 'parameters', label: 'Parameters' },
];

// UI state is kept by build URL, so it survives when the list is refreshed with new build objects
const expandedBuilds = reactive(new Set<string>());
const activeTabs = reactive<Record<string, string>>({});
const autoOpenedBuilds = new Set<string>();

const expand = (build: JenkinsBuild, tab: string) => {
  activeTabs[build.url] = tab;
  expandedBuilds.add(build.url);
}

const toggleExpanded = (build: JenkinsBuild) => {
  if (expandedBuilds.has(build.url)) {
    expandedBuilds.delete(build.url);
  } else {
    expand(build, isWaitingForInput(build) ? 'parameters' : 'details');
  }
}

const isExpanded = (build: JenkinsBuild): boolean => {
  return expandedBuilds.has(build.url);
}

// A build waiting for input opens its input form once, so nobody has to search for it
watch(() => props.builds, (builds) => {
  for (const build of builds) {
    if (isWaitingForInput(build) && !autoOpenedBuilds.has(build.url)) {
      autoOpenedBuilds.add(build.url);
      expand(build, 'parameters');
    }
  }
}, { immediate: true })
</script>

<style scoped>
.branch-details {
  margin: 0;
  padding: 0.5rem 0;
}

/*
 * One grid for the whole list; header and build rows take its columns (subgrid), so columns can
 * be as wide as their widest content and still line up. The user column too, up to a limit
 * (longer names are cut). The project gets the rest; without it, the start time does (so it and
 * the actions sit at the right end). Started and duration have a minimum width, so ticking
 * times don't move the columns.
 */
.build-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  column-gap: 1rem;
  /* expand | # | status | duration | user | started | actions */
  grid-template-columns: 1.75em max-content minmax(7em, max-content) minmax(5em, max-content) fit-content(14em) minmax(5.5em, 1fr) max-content;
}

.build-list.with-job {
  /* expand | project | # | status | duration | user | started | actions */
  grid-template-columns: 1.75em minmax(10em, 1fr) max-content minmax(7em, max-content) minmax(5em, max-content) fit-content(10em) minmax(5.5em, max-content) max-content;
}

.build-header {
  font-weight: 600;
  color: #333;
}

/* Headings look alike, whatever the look of their column's cells */
.build-header > div {
  color: inherit;
  font-size: 1rem;
}

.build-row {
  font-size: 1rem;
}

.build-row,
.build-header {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  /* Chevron and action icon inset from the edges, text slightly indented */
  padding: 0.5rem;
  border-bottom: 1px solid #ccc;
  align-items: center;
}

.build-expand {
  text-align: center;
}

.expand-btn {
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #666;
  transition: color 0.2s;
  width: 1.5em;
  height: 1.5em;
}

.expand-btn:hover {
  color: var(--color-link);
}

.build-job {
  min-width: 0;
  line-height: 1.3;
}

.job-segment {
  white-space: nowrap;
}

.build-job a {
  color: inherit;
  text-decoration: none;
}

.build-job a:hover {
  color: var(--color-link);
  text-decoration: underline;
}

.build-number {
  text-align: left;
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

.build-result {
  text-align: left;
}

.build-duration {
  text-align: left;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-variant-numeric: tabular-nums;
}

.build-duration-estimate {}

/* User and start time never wrap, so all rows keep the same height */
.build-user {
  min-width: 0;
  text-align: left;
  color: #444;
  font-size: 0.95em;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.build-start {
  text-align: right;
  color: #555;
  font-size: 0.96em;
  white-space: nowrap;
}

.build-actions {
  text-align: right;
}

.action-buttons {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  align-items: center;
}

.action-btn {
  background: none;
  border: none;
  cursor: pointer;
  padding: 0.25rem;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #666;
  transition: color 0.2s;
}

.action-btn:hover {
  color: var(--color-error);
}

.action-pending,
.action-pending:hover {
  cursor: default;
  color: #6a1b9a;
}

.force-btn {
  padding: 0.1rem 0.5rem;
  border: 1px solid var(--color-error);
  border-radius: 4px;
  color: var(--color-error);
  font-size: 0.8rem;
  white-space: nowrap;
}

.force-btn:hover {
  background: var(--color-error);
  color: white;
}

.cancel-btn svg {
  pointer-events: none;
}

/*
 * Narrow (mobile): no columns side by side and no horizontal scrolling. Each build
 * becomes a stacked row: the project (or build number and status) first, the rest
 * as a quieter meta line below it. The column header goes away.
 */
/* Narrow content: drop low-priority columns first, right to left */
@container (max-width: 800px) {
  .build-list { grid-template-columns: 1.75em max-content minmax(7em, max-content) minmax(5em, max-content) minmax(5.5em, 1fr) max-content; }
  .build-list.with-job { grid-template-columns: 1.75em minmax(10em, 1fr) max-content minmax(7em, max-content) minmax(5em, max-content) minmax(5.5em, max-content) max-content; }
  .build-user { display: none; }
}
@container (max-width: 650px) {
  .build-list { grid-template-columns: 1.75em max-content minmax(7em, max-content) minmax(5.5em, 1fr) max-content; }
  .build-list.with-job { grid-template-columns: 1.75em minmax(10em, 1fr) max-content minmax(7em, max-content) minmax(5.5em, max-content) max-content; }
  .build-duration { display: none; }
}

@media (max-width: 880px) {
  .build-list,
  .build-list.with-job {
    display: block;
  }

  .build-header {
    display: none;
  }

  .build-row {
    display: grid;
    grid-template-columns: 1.25rem 3.25rem 1fr 4.75rem 2rem;
    grid-template-areas: "expand number result start actions";
    column-gap: 0.5rem;
    row-gap: 0.2rem;
    padding-inline: 0.25rem;
  }

  .build-list.with-job .build-row {
    grid-template-columns: 1.25rem minmax(0, 1fr) auto 4.75rem 2rem;
    grid-template-areas: "expand job result start actions";
  }

  .build-expand { grid-area: expand; }
  .build-job { grid-area: job; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .build-number { grid-area: number; }
  .build-result { grid-area: result; display: flex; align-items: center; justify-content: flex-end; }
  .build-duration,
  .build-user { display: none; }
  .build-start { grid-area: start; text-align: right; }
  .build-actions { grid-area: actions; display: flex; justify-content: center; }

  /* The meta line is quieter than the first line */
  .build-list.with-job .build-number,
  .build-list.with-job .build-user { display: none; }
  .build-list.with-job .build-number,
  .build-duration,
  .build-user,
  .build-start {
    color: #666;
    font-size: 0.9em;
  }

  .expand-btn {
    width: 1.25rem;
    height: 1.25rem;
  }

  /* Flush with the chevron: no wasted indent on mobile, smaller text */
  .build-list .build-log-row {
    padding: 0 0.25rem;
    font-size: 0.9rem;
  }

  .build-log-row :deep(.tab-button) {
    padding: 0.4rem 0.6rem;
  }
}

/* The expanded build spans the whole width of the list's grid */
.build-log-row {
  grid-column: 1 / -1;
  min-width: 0;
  background-color: #f9f9f9;
  padding: 0 1rem 0 3rem;
  border-bottom: 1px solid #ddd;
}

</style>
