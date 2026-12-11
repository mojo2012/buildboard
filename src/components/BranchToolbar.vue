<script setup lang="ts">
import { errorMessage } from '#app/utils/errors.ts';
import type { JenkinsJob, JenkinsParameterDefinition, JenkinsParameterValues } from '#app/api/JenkinsApi.ts';
import Toolbar from '#app/components/toolbar/Toolbar.vue';
import type { ToolbarAction } from '#app/components/toolbar/types.ts';
import ParameterForm, { defaultParameterValues } from '#app/components/params/ParameterForm.vue';
import { notifyActivityChanged } from '#app/composables/useActivitySignal.ts';
import { useChangeCheck, type ChangeCheckOutcome } from '#app/composables/useChangeCheck.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { computed, onMounted, ref, toRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const props = defineProps<{
  job: JenkinsJob;
  isRefreshing?: boolean;
}>();

const emit = defineEmits<{
  (e: 'buildStarted'): void;
  (e: 'refresh'): void;
}>();

const jenkins = useJenkinsApi();
const route = useRoute();
const router = useRouter();

const parameters = ref<JenkinsParameterDefinition[]>([]);
// Until the definitions are known it's unclear whether the start form is needed
const parametersLoaded = ref(false);
const values = ref<JenkinsParameterValues>({});
const showStartForm = ref(false);
const isStarting = ref(false);
const message = ref<{ type: 'success' | 'error'; text: string } | null>(null);

onMounted(async () => {
  try {
    parameters.value = await jenkins.getJobParameterDefinitions(props.job.fullName);
  } catch {
    // Without definitions the job is started without parameters
    parameters.value = [];
  } finally {
    parametersLoaded.value = true;
  }

  // "?start=1" (e.g. from the branch list of a project) opens the start form right away
  if (route.query.start && parameters.value.length > 0) {
    values.value = defaultParameterValues(parameters.value);
    showStartForm.value = true;
    router.replace({ query: { ...route.query, start: undefined } });
  }
});

function onBuildClick() {
  message.value = null;

  if (parameters.value.length > 0) {
    values.value = defaultParameterValues(parameters.value);
    showStartForm.value = !showStartForm.value;
  } else {
    start();
  }
}

// Branches of a multibranch project: check the repository for new commits (scan of the project)
const changeCheck = useChangeCheck(toRef(props, 'job'), onChangeCheckDone);

function checkForChanges() {
  message.value = null;
  changeCheck.check();
}

const CHANGE_CHECK_MESSAGES: Record<ChangeCheckOutcome['kind'], { type: 'success' | 'error'; text: string }> = {
  'build-scheduled': { type: 'success', text: 'New commits found, build scheduled.' },
  'changed-not-built': { type: 'success', text: 'New commits found; the project settings start no build for them.' },
  unchanged: { type: 'success', text: 'No new commits.' },
  finished: { type: 'success', text: 'Check finished.' },
  failed: { type: 'error', text: 'Check for changes failed' },
  timeout: { type: 'error', text: 'The check is taking long; see the scan log of the project in Jenkins.' },
};

function onChangeCheckDone(outcome: ChangeCheckOutcome) {
  const { type, text } = CHANGE_CHECK_MESSAGES[outcome.kind];
  message.value = { type, text: 'detail' in outcome && outcome.detail ? `${text}: ${outcome.detail}` : text };
  // The build list waits for the new build to show up
  if (outcome.kind === 'build-scheduled') emit('buildStarted');
}

const actions = computed<ToolbarAction[]>(() => [
  {
    id: 'build', label: parameters.value.length ? 'Build with parameters' : 'Build now', icon: 'play', primary: true,
    disabled: isStarting.value || !props.job.buildable || !parametersLoaded.value,
    title: props.job.buildable ? undefined : 'This job is disabled',
    onClick: onBuildClick,
  },
  { id: 'refresh', label: 'Refresh', disabled: props.isRefreshing, onClick: () => emit('refresh') },
  ...(changeCheck.project.value
    ? [{
        id: 'check', label: changeCheck.isChecking.value ? 'Checking...' : 'Check for changes', icon: 'refresh' as const,
        busy: changeCheck.isChecking.value, disabled: changeCheck.isChecking.value,
        title: 'Checks the repository for new commits and builds the branch if there are any (scans the whole project)',
        onClick: checkForChanges,
      }]
    : []),
  { id: 'jenkins', label: 'Open in Jenkins', href: props.job.url, end: true },
]);

async function start() {
  isStarting.value = true;
  message.value = null;

  try {
    await jenkins.startBuild(props.job.fullName, parameters.value.length > 0 ? values.value : undefined);
    // The build shows up in the list as scheduled, no message needed
    showStartForm.value = false;
    notifyActivityChanged();
    emit('buildStarted');
  } catch (err) {
    message.value = { type: 'error', text: `Failed to start build: ${errorMessage(err)}` };
  } finally {
    isStarting.value = false;
  }
}
</script>

<template>
  <div class="branch-toolbar">
    <Toolbar :actions="actions" />
    <div v-if="message" class="toolbar-message" :class="'text-' + message.type">{{ message.text }}</div>

    <form v-if="showStartForm" class="start-form" @submit.prevent="start">
      <ParameterForm v-model="values" :parameters="parameters" :disabled="isStarting" />
      <div class="start-actions">
        <button type="submit" class="btn btn-primary" :disabled="isStarting">{{ isStarting ? 'Starting...' : 'Start build' }}</button>
        <button type="button" class="btn" :disabled="isStarting" @click="showStartForm = false">Cancel</button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.branch-toolbar {
  padding: 0.6rem 0.5rem;
  border-bottom: 1px solid #ddd;
  text-align: left;
}

.toolbar-message {
  margin-top: 0.4rem;
  font-size: 0.9rem;
}

.start-form {
  margin-top: 0.75rem;
  padding: 0.75rem 1rem;
  border: 1px solid #ddd;
  border-radius: 6px;
  background: #fafafa;
}

.start-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.5rem;
}

</style>
