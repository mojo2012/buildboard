<script setup lang="ts">
import type { JenkinsParameterValues, JenkinsPendingInput } from '#app/api/JenkinsApi.ts';
import ParameterForm from '#app/components/params/ParameterForm.vue';
import type { BuildParameterValue } from '#app/composables/useBuildParameters.ts';
import { onMounted, onUnmounted } from 'vue';

/**
 * Parameters of a build: pending input steps (editable while the build waits for input)
 * and the values the build was started with (read-only).
 * Generic: the owning view loads the state (useBuildParameters) and passes it in;
 * shown/hidden tell it to start/stop loading and polling, editing, submitting
 * and aborting an input are events.
 */
defineProps<{
  /** Jenkins page where a pending input can be answered, if it can't be shown here */
  jenkinsInputUrl: string;
  error: string | null;
  isLoaded: boolean;
  pendingInputs: JenkinsPendingInput[];
  inputValues: Record<string, JenkinsParameterValues>;
  busyInputId: string | null;
  showInputFallback: boolean;
  buildParameters: BuildParameterValue[];
  usedInputSteps: boolean;
  description: string | null;
}>();

const emit = defineEmits<{
  shown: [];
  hidden: [];
  updateInputValues: [inputId: string, values: JenkinsParameterValues];
  submitInput: [input: JenkinsPendingInput];
  abortInput: [input: JenkinsPendingInput];
}>();

onMounted(() => emit('shown'));
onUnmounted(() => emit('hidden'));

function confirmAbort(input: JenkinsPendingInput) {
  if (window.confirm('Abort this input? This aborts the build.')) emit('abortInput', input);
}

function formatValue(param: BuildParameterValue): string {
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
          :model-value="inputValues[input.id] ?? {}"
          @update:model-value="emit('updateInputValues', input.id, $event)"
          :parameters="input.parameters"
          :disabled="busyInputId === input.id" />
        <div class="input-actions">
          <button type="button" class="btn btn-primary" :disabled="busyInputId !== null" @click="emit('submitInput', input)">
            {{ input.proceedText }}
          </button>
          <button type="button" class="btn" :disabled="busyInputId !== null" @click="confirmAbort(input)">Abort</button>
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
          <a class="btn btn-primary" :href="jenkinsInputUrl" target="_blank" rel="noopener">Answer in Jenkins</a>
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
        <p v-if="description" class="input-description">{{ description }}</p>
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
