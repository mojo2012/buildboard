<script setup lang="ts">
import { errorMessage } from '#app/utils/errors.ts';
import type { JenkinsJob, JenkinsParameterDefinition, JenkinsParameterValues } from '#app/api/JenkinsApi.ts';
import ParameterForm, { defaultParameterValues } from '#app/components/params/ParameterForm.vue';
import { notifyActivityChanged } from '#app/composables/useActivitySignal.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { onMounted, ref } from 'vue';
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

async function start() {
  isStarting.value = true;
  message.value = null;

  try {
    await jenkins.startBuild(props.job.fullName, parameters.value.length > 0 ? values.value : undefined);
    showStartForm.value = false;
    message.value = { type: 'success', text: 'Build scheduled.' };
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
    <div class="toolbar-row">
      <button type="button" class="btn btn-primary" :disabled="isStarting || !job.buildable || !parametersLoaded" @click="onBuildClick"
              :title="job.buildable ? '' : 'This job is disabled'">
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 2.5v11l9-5.5z" fill="currentColor" /></svg>
        {{ parameters.length ? 'Build with parameters' : 'Build now' }}
      </button>
      <button type="button" class="btn" :disabled="isRefreshing" @click="emit('refresh')">Refresh</button>

      <span v-if="message" class="toolbar-message" :class="'text-' + message.type">{{ message.text }}</span>

      <a class="jenkins-link" :href="job.url" target="_blank" rel="noopener">Open in Jenkins</a>
    </div>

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

.toolbar-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.jenkins-link {
  margin-left: auto;
  color: var(--color-link);
  text-decoration: none;
}

.jenkins-link:hover {
  text-decoration: underline;
}

.toolbar-message {
  margin-left: 0.5rem;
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
