<script setup lang="ts">
import type { JenkinsBuild, JenkinsParameterValues, JenkinsPendingInput } from '#app/api/JenkinsApi.ts';
import ParameterForm, { defaultParameterValues } from '#app/components/params/ParameterForm.vue';
import { notifyActivityChanged } from '#app/composables/useActivitySignal.ts';
import { useBuildDetails } from '#app/composables/useBuildDetails.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { usePolling } from '#app/composables/usePolling.ts';
import { isWaitingForInput } from '#app/utils/builds.ts';
import { errorMessage } from '#app/utils/errors.ts';
import { computed, ref } from 'vue';

/**
 * Parameters of a build: pending input steps (editable while the build waits for input)
 * and the values the build was started with (read-only).
 */
const props = defineProps<{
  build: JenkinsBuild;
}>();

const emit = defineEmits<{
  /** An input was submitted or aborted, so the build state changed */
  (e: 'inputHandled'): void;
}>();

const jenkins = useJenkinsApi();
const { details, error: detailsError, refresh: refreshDetails } = useBuildDetails(props.build);

const INPUT_POLL_MS = 3000;

const pendingInputs = ref<JenkinsPendingInput[]>([]);
const inputValues = ref<Record<string, JenkinsParameterValues>>({});
const busyInputId = ref<string | null>(null);
const inputError = ref<string | null>(null);
/** Jenkins can't list the pending inputs (Pipeline: REST API plugin missing) */
const inputsUnavailable = ref(false);

const error = computed(() => inputError.value ?? detailsError.value);
const isLoaded = computed(() => details.value !== null || detailsError.value !== null);

interface ParameterValue {
  name: string;
  value: unknown;
  _class: string;
}

const buildParameters = computed<ParameterValue[]>(() =>
  (details.value?.actions ?? [])
    .filter(a => a?._class === 'hudson.model.ParametersAction')
    .flatMap(a => a.parameters ?? [])
);

/** Waiting for input that can only be answered in Jenkins */
const showInputFallback = computed(() => inputsUnavailable.value && isWaitingForInput(details.value ?? props.build));

/** The pipeline used an input step at some point */
const usedInputSteps = computed(() =>
  (details.value?.actions ?? []).some(a => a?._class === 'org.jenkinsci.plugins.workflow.support.steps.input.InputAction')
);

/** A pipeline can ask for several inputs one after another, so they are polled while it runs */
async function loadPendingInputs() {
  if (!props.build.building && !details.value?.building) {
    pendingInputs.value = [];
    return;
  }

  try {
    const result = await jenkins.getPendingInputs(props.build);
    inputsUnavailable.value = result === null;
    const inputs = result ?? [];
    // Keep values the user already entered; initialize new inputs with their defaults
    for (const input of inputs) {
      inputValues.value[input.id] ??= defaultParameterValues(input.parameters);
    }
    pendingInputs.value = inputs;
    inputError.value = null;
  } catch (err) {
    inputError.value = errorMessage(err);
  }
}

usePolling(loadPendingInputs, () => (details.value?.building !== false ? INPUT_POLL_MS : null), { immediate: true });

async function handle(input: JenkinsPendingInput, action: 'proceed' | 'abort') {
  if (action === 'abort' && !window.confirm('Abort this input? This aborts the build.')) return;

  busyInputId.value = input.id;
  inputError.value = null;

  try {
    if (action === 'proceed') {
      await jenkins.submitInput(input, inputValues.value[input.id] ?? {});
    } else {
      await jenkins.abortInput(input);
    }
    pendingInputs.value = pendingInputs.value.filter(i => i.id !== input.id);
    refreshDetails();
    emit('inputHandled');
    notifyActivityChanged();
  } catch (err) {
    inputError.value = `Failed to ${action === 'proceed' ? 'submit' : 'abort'} input: ${errorMessage(err)}`;
  } finally {
    busyInputId.value = null;
  }
}

function formatValue(param: ParameterValue): string {
  if (param._class.includes('Password')) return '••••••';
  if (typeof param.value === 'boolean') return param.value ? 'Yes' : 'No';
  if (param.value === undefined || param.value === null || param.value === '') return '—';
  return String(param.value);
}
</script>

<template>
  <div class="build-parameters">
    <div v-if="error" class="params-error">{{ error }}</div>
    <div v-if="!isLoaded" class="params-muted">Loading parameters...</div>

    <template v-else>
      <!-- Inputs the running pipeline is waiting for -->
      <section v-for="input in pendingInputs" :key="input.id" class="pending-input">
        <h4>{{ input.message }}</h4>
        <ParameterForm
          v-if="input.parameters.length"
          v-model="inputValues[input.id]"
          :parameters="input.parameters"
          :disabled="busyInputId === input.id" />
        <div class="input-actions">
          <button type="button" class="btn btn-primary" :disabled="busyInputId !== null" @click="handle(input, 'proceed')">
            {{ input.proceedText }}
          </button>
          <button type="button" class="btn" :disabled="busyInputId !== null" @click="handle(input, 'abort')">Abort</button>
        </div>
      </section>

      <!-- Waiting for input, but Jenkins can't list the inputs: answer them in Jenkins -->
      <section v-if="showInputFallback" class="pending-input">
        <h4>This build is waiting for input</h4>
        <p class="params-muted">
          Buildboard can't show the input form: Jenkins needs the
          <a href="https://plugins.jenkins.io/pipeline-rest-api/" target="_blank" rel="noopener">Pipeline: REST API</a>
          plugin for that.
        </p>
        <div class="input-actions">
          <a class="btn btn-primary" :href="build.url + 'input/'" target="_blank" rel="noopener">Answer in Jenkins</a>
        </div>
      </section>

      <!-- Values the build was started with -->
      <section v-if="buildParameters.length" class="params-section">
        <h4>Build parameters</h4>
        <dl class="params-list">
          <template v-for="param in buildParameters" :key="param.name">
            <dt>{{ param.name }}</dt>
            <dd>{{ formatValue(param) }}</dd>
          </template>
        </dl>
      </section>

      <!-- Values entered in input steps are not available via the Jenkins API -->
      <section v-if="usedInputSteps && !pendingInputs.length && !showInputFallback" class="params-section">
        <h4>Input</h4>
        <p v-if="details?.description" class="input-description">{{ details.description }}</p>
        <p v-else class="params-muted">
          This build asked for input. Jenkins doesn't store the entered values in a way the API can provide;
          the pipeline can record them in the build description to show them here.
        </p>
      </section>

      <p v-if="!pendingInputs.length && !buildParameters.length && !usedInputSteps" class="params-muted">
        This build has no parameters.
      </p>
    </template>
  </div>
</template>

<style scoped>
h4 {
  margin: 0 0 0.6rem;
  font-size: 1rem;
}

.pending-input {
  border: 1px solid #ffe082;
  background: #fffbea;
  border-radius: 6px;
  padding: 0.75rem 1rem;
  margin-bottom: 1rem;
}

.input-actions a.btn {
  text-decoration: none;
}

.input-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.75rem;
}

.params-section {
  margin-bottom: 1rem;
}

.params-list {
  display: grid;
  grid-template-columns: max-content 1fr;
  column-gap: 1.5rem;
  row-gap: 0.3rem;
  margin: 0;
}

.params-list dt {
  font-family: monospace, monospace;
  font-size: 0.9rem;
  color: #444;
}

.params-list dd {
  margin: 0;
  white-space: pre-wrap;
}

.input-description {
  margin: 0;
  white-space: pre-wrap;
}

.params-muted {
  color: #777;
  margin: 0;
}

.params-error {
  color: var(--color-error);
  text-align: center;
  padding-bottom: 0.5rem;
}

</style>
