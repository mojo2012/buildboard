<script setup lang="ts">
import type { JenkinsBuild, JenkinsJob, JenkinsQueuedItem } from '#app/api/JenkinsApi.ts';
import BranchDetails from '#app/components/BranchDetails.vue';
import BranchToolbar from '#app/components/BranchToolbar.vue';
import BreadCrumbs from '#app/components/BreadCrumbs.vue';
import Pagination from '#app/components/Pagination.vue';
import Spinner from '#app/components/Spinner.vue';
import { watchJobActivity } from '#app/composables/useActivity.ts';
import { STOPPING_REFRESH_MS, useBuildActions } from '#app/composables/useBuildActions.ts';
import { useBranchToolbar } from '#app/composables/useBranchToolbar.ts';
import { useBuildConsole } from '#app/composables/useBuildConsole.ts';
import { useBuildParameters } from '#app/composables/useBuildParameters.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { usePolling } from '#app/composables/usePolling.ts';
import { errorMessage } from '#app/utils/errors.ts';
import { onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

/** Build list of a job (pipeline, branch of a multibranch project, freestyle project, ...) */
const props = defineProps<{
  fullName: string;
}>();

const jenkins = useJenkinsApi();
const route = useRoute();
const router = useRouter();

const DEFAULT_PAGE_SIZE = 20;

const isLoading = ref(true);
const isPageLoading = ref(false);
const loadError = ref<string | null>(null);
const job = ref<JenkinsJob | null>(null);

const builds = ref<JenkinsBuild[]>([]);
/** Builds waiting in the queue; shown above the builds on the first page */
const queuedBuilds = ref<JenkinsQueuedItem[]>([]);
/** Queue ids of waiting builds being cancelled */
const cancellingQueued = reactive(new Set<number>());
const queueError = ref<string | null>(null);
const totalBuilds = ref(0);
const page = ref(1);
const pageSize = ref(DEFAULT_PAGE_SIZE);

// Ignores responses of outdated requests when pages are switched quickly
let pageRequestId = 0;

/*
 * Auto refresh: while a build is running (status, input required) or waiting in the queue, or a
 * newly started build hasn't shown up yet, the current page is reloaded periodically.
 */
const AUTO_REFRESH_MS = 4000;
const WAIT_FOR_STARTED_BUILD_MS = 60_000;
let waitForBuildUntil = 0;
let totalBeforeStart = 0;

const isWaitingForStartedBuild = () => Date.now() < waitForBuildUntil && totalBuilds.value <= totalBeforeStart;

// Cancel, force stop and delete
const { pendingActions, actionError, isStopping, syncWithBuilds, runBuildAction } = useBuildActions(() => loadBuilds({ silent: true }));

// Parameters panels of the builds: loaded/polled only while a panel is shown;
// BranchDetails passes the state through to the generic BuildParameters
const {
  parameterStates,
  showParameters,
  hideParameters,
  updateInputValues,
  submitInput,
  abortInput,
} = useBuildParameters({ builds, onInputHandled: () => loadBuilds({ silent: true }) });

// Console panels of the builds: streamed only while a panel is shown;
// BranchDetails passes the state through to the generic BuildConsoleOutput
const { consoleStates, showConsole, hideConsole, loadFlowNodes } = useBuildConsole();

const autoRefresh = usePolling(
  () => loadBuilds({ silent: true }),
  () => {
    if (isStopping()) return STOPPING_REFRESH_MS;
    return builds.value.some(b => b.building) || queuedBuilds.value.length > 0 || isWaitingForStartedBuild()
      ? AUTO_REFRESH_MS
      : null;
  }
);

// Builds started or finished elsewhere (SCM trigger, scan, other users), seen by the activity menu
watchJobActivity(name => name === props.fullName, () => {
  if (!isLoading.value) autoRefresh.refresh();
});

async function loadJob() {
  isLoading.value = true;
  loadError.value = null;

  try {
    [job.value] = await Promise.all([jenkins.getJob(props.fullName), loadBuilds()]);
  } catch (err) {
    loadError.value = errorMessage(err);
  } finally {
    isLoading.value = false;
  }
}

async function loadBuilds(options: { silent?: boolean } = {}) {
  const requestId = ++pageRequestId;
  // Silent reloads (auto refresh) don't dim the list
  if (!options.silent) isPageLoading.value = true;

  try {
    // Counting all builds is expensive; the auto refresh only needs it to notice a new build
    const withTotal = !options.silent || isWaitingForStartedBuild();
    const [result, queued] = await Promise.all([
      jenkins.getBuildPage(props.fullName, page.value, pageSize.value, { withTotal }),
      // Waiting builds are newer than all others, so they belong on the first page
      page.value === 1 ? jenkins.getQueuedBuilds(props.fullName).catch(() => []) : [],
    ]);
    if (requestId !== pageRequestId) return;

    builds.value = result.builds;
    queuedBuilds.value = queued;
    syncWithBuilds(result.builds);
    if (result.total !== undefined) totalBuilds.value = result.total;
    autoRefresh.schedule();

    // The current page may no longer exist, e.g. after deleting the last build on it
    const lastPage = Math.max(1, Math.ceil(totalBuilds.value / pageSize.value));
    if (page.value > lastPage) page.value = lastPage;
  } finally {
    if (requestId === pageRequestId) isPageLoading.value = false;
  }
}

function onBuildStarted() {
  totalBeforeStart = totalBuilds.value;
  waitForBuildUntil = Date.now() + WAIT_FOR_STARTED_BUILD_MS;
  // The new build is the newest, so it appears on the first page
  if (page.value !== 1) page.value = 1;
  else autoRefresh.refresh();
}

// Toolbar state and actions (build, parameters, check for changes); the
// toolbar itself is generic and only receives props and emits events
const {
  parameters: buildParameters,
  parametersLoaded: buildParametersLoaded,
  values: buildParameterValues,
  showStartForm,
  isStarting,
  message: toolbarMessage,
  canCheckForChanges,
  isCheckingForChanges,
  onBuildClick,
  checkForChanges,
  startBuild,
  cancelStart,
} = useBranchToolbar({
  job,
  onBuildStarted,
  // "?start=1" (e.g. from the branch list of a project) opens the start form
  // right away; once it is open, the parameter is dropped from the URL
  startFormRequested: !!route.query.start,
  onStartFormOpened: () => router.replace({ query: { ...route.query, start: undefined } }),
});

async function cancelQueued(item: JenkinsQueuedItem) {
  cancellingQueued.add(item.id);
  queueError.value = null;

  try {
    await jenkins.cancelQueuedBuild(item);
    await loadBuilds({ silent: true });
  } catch (err) {
    queueError.value = `Failed to cancel the waiting build: ${errorMessage(err)}`;
  } finally {
    cancellingQueued.delete(item.id);
  }
}

onMounted(loadJob);

watch([page, pageSize], () => {
  if (!isLoading.value) loadBuilds();
});
</script>

<template>
  <section class="view branch-view">
    <div v-if="isLoading" class="view-loading"><Spinner /></div>
    <div v-else-if="loadError" class="view-loading text-error">Failed to load the job: {{ loadError }}</div>
    <template v-else-if="job">
      <BreadCrumbs :full-name="fullName" />
      <BranchToolbar :buildable="job.buildable" :job-url="job.url" :parameters="buildParameters"
                     :parameters-loaded="buildParametersLoaded" v-model:values="buildParameterValues"
                     :show-start-form="showStartForm" :is-starting="isStarting" :message="toolbarMessage"
                     :can-check-for-changes="canCheckForChanges" :is-checking-for-changes="isCheckingForChanges"
                     :is-refreshing="isPageLoading" @build="onBuildClick" @refresh="loadBuilds()"
                     @check-for-changes="checkForChanges" @start="startBuild" @cancel-start="cancelStart" />
      <div v-if="actionError || queueError" class="message message-error action-error">{{ actionError || queueError }}</div>
      <div class="build-page" :class="{ 'page-loading': isPageLoading }">
        <BranchDetails :builds="builds" :queued-builds="queuedBuilds" :cancelling-queued="cancellingQueued"
                       :pending-actions="pendingActions" @cancel-queued="cancelQueued"
                       @cancel="runBuildAction($event, 'cancel')" @force-stop="runBuildAction"
                       @delete="runBuildAction($event, 'delete')" :parameter-states="parameterStates"
                       @parameters-shown="showParameters" @parameters-hidden="hideParameters"
                       :console-states="consoleStates" @console-shown="showConsole"
                       @console-hidden="hideConsole" @load-flow-nodes="loadFlowNodes"
                       @update-input-values="updateInputValues" @submit-input="submitInput"
                       @abort-input="abortInput" />
        <Pagination v-if="totalBuilds > 0" v-model:page="page" v-model:page-size="pageSize" :total="totalBuilds" class="build-pagination" />
      </div>
    </template>
  </section>
</template>

<style scoped>
.build-page {
  transition: opacity 0.15s;
  padding-inline: 0.5rem;
}

/* Keep the current page visible (dimmed) while the next one loads */
.build-page.page-loading {
  opacity: 0.5;
  pointer-events: none;
}

.build-pagination {
  padding-left: 0.5rem;
  padding-right: 0.5rem;
}

.action-error {
  margin: 0.5rem;
}
</style>
