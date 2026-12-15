<script setup lang="ts">
import type { JenkinsBuild } from '#app/api/JenkinsApi.ts';
import BranchDetails from '#app/components/BranchDetails.vue';
import Spinner from '#app/components/Spinner.vue';
import { STOPPING_REFRESH_MS, useBuildActions } from '#app/composables/useBuildActions.ts';
import { useBuildConsole } from '#app/composables/useBuildConsole.ts';
import { useBuildParameters } from '#app/composables/useBuildParameters.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { watchJobActivity } from '#app/composables/useActivity.ts';
import { usePolling } from '#app/composables/usePolling.ts';
import { errorMessage } from '#app/utils/errors.ts';
import { ref } from 'vue';

/** Start page: the newest builds of all projects and folders */
const jenkins = useJenkinsApi();

const PAGE_SIZE = 25;
const MAX_BUILDS = 200;
/** While builds run: status and duration; otherwise new builds started elsewhere */
const RUNNING_REFRESH_MS = 4000;
const IDLE_REFRESH_MS = 15_000;

const builds = ref<JenkinsBuild[]>([]);
const limit = ref(PAGE_SIZE);
const isLoading = ref(true);
const isLoadingMore = ref(false);
const loadError = ref<string | null>(null);

// Ignores responses of outdated requests (e.g. an auto refresh overtaken by "Show more")
let requestId = 0;

async function loadBuilds() {
  const id = ++requestId;
  try {
    const result = await jenkins.getRecentBuilds(limit.value);
    if (id !== requestId) return;
    builds.value = result;
    syncWithBuilds(result);
    loadError.value = null;
  } catch (err) {
    if (id === requestId) loadError.value = errorMessage(err);
  } finally {
    if (id === requestId) isLoading.value = false;
  }
}

// Cancel, force stop and delete, as on the job pages
const { pendingActions, actionError, isStopping, syncWithBuilds, runBuildAction } = useBuildActions(loadBuilds);

const polling = usePolling(
  loadBuilds,
  () => (isStopping() ? STOPPING_REFRESH_MS : builds.value.some(b => b.building) ? RUNNING_REFRESH_MS : IDLE_REFRESH_MS),
  { immediate: true }
);

// Parameters panels of the builds: loaded/polled only while a panel is shown;
// BranchDetails passes the state through to the generic BuildParameters
const {
  parameterStates,
  showParameters,
  hideParameters,
  updateInputValues,
  submitInput,
  abortInput,
} = useBuildParameters({ builds, onInputHandled: () => polling.refresh() });

// Console panels of the builds: streamed only while a panel is shown;
// BranchDetails passes the state through to the generic BuildConsoleOutput
const { consoleStates, showConsole, hideConsole, loadFlowNodes } = useBuildConsole();

// Builds started or finished anywhere: refresh right away instead of at the next idle refresh
watchJobActivity(() => true, () => {
  if (!isLoading.value) polling.refresh();
});

async function showMore() {
  limit.value = Math.min(limit.value + PAGE_SIZE, MAX_BUILDS);
  isLoadingMore.value = true;
  await polling.refresh();
  isLoadingMore.value = false;
}
</script>

<template>
  <section class="view home-view">
    <div v-if="isLoading" class="view-loading"><Spinner /></div>
    <div v-else-if="loadError && builds.length === 0" class="view-loading text-error">Failed to load the builds: {{ loadError }}</div>
    <div v-else class="home-content">
      <h2>Recent builds</h2>
      <p class="muted subtitle">Newest builds of all projects and folders</p>

      <div v-if="actionError" class="message message-error">{{ actionError }}</div>
      <div v-if="loadError" class="message message-error">Failed to refresh: {{ loadError }}</div>

      <p v-if="builds.length === 0" class="muted">No builds yet.</p>
      <template v-else>
        <BranchDetails :builds="builds" :pending-actions="pendingActions" show-job
                       @cancel="runBuildAction($event, 'cancel')" @force-stop="runBuildAction"
                       @delete="runBuildAction($event, 'delete')" :parameter-states="parameterStates"
                       @parameters-shown="showParameters" @parameters-hidden="hideParameters"
                       :console-states="consoleStates" @console-shown="showConsole"
                       @console-hidden="hideConsole" @load-flow-nodes="loadFlowNodes"
                       @update-input-values="updateInputValues" @submit-input="submitInput"
                       @abort-input="abortInput" />

        <div v-if="builds.length >= limit && limit < MAX_BUILDS" class="show-more">
          <button type="button" class="btn" :disabled="isLoadingMore" @click="showMore">
            {{ isLoadingMore ? 'Loading…' : 'Show more' }}
          </button>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.home-content {
  padding: 0.5rem 0.5rem 2rem;
  text-align: left;
}

h2 {
  margin: 0.25rem 0;
}

.subtitle {
  margin: 0 0 0.5rem;
}

.message {
  margin: 0.5rem;
}

.show-more {
  display: flex;
  justify-content: center;
  padding: 1rem 0;
}
</style>
