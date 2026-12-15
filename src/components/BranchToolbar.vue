<script setup lang="ts">
import type { JenkinsParameterDefinition, JenkinsParameterValues } from '#app/api/JenkinsApi.ts';
import ParameterForm from '#app/components/params/ParameterForm.vue';
import Toolbar from '#app/components/toolbar/Toolbar.vue';
import type { ToolbarAction } from '#app/components/toolbar/types.ts';
import { computed } from 'vue';

/**
 * Toolbar of a branch/job page: build (with parameters), refresh, check for
 * changes and the link to Jenkins, plus the parameter form and messages.
 * Generic: BranchView loads the state and passes it in;
 * clicks and submitting the form are events.
 */
const props = defineProps<{
  buildable: boolean;
  jobUrl: string;
  parameters: JenkinsParameterDefinition[];
  parametersLoaded: boolean;
  showStartForm: boolean;
  isStarting: boolean;
  message: { type: 'success' | 'error'; text: string } | null;
  canCheckForChanges: boolean;
  isCheckingForChanges: boolean;
  isRefreshing?: boolean;
}>();

const values = defineModel<JenkinsParameterValues>('values', { required: true });

const emit = defineEmits<{
  build: [];
  refresh: [];
  checkForChanges: [];
  start: [];
  cancelStart: [];
}>();

const actions = computed<ToolbarAction[]>(() => [
  {
    id: 'build', label: props.parameters.length ? 'Build with parameters' : 'Build now', icon: 'play', primary: true,
    disabled: props.isStarting || !props.buildable || !props.parametersLoaded,
    title: props.buildable ? undefined : 'This job is disabled',
    onClick: () => emit('build'),
  },
  { id: 'refresh', label: 'Refresh', disabled: props.isRefreshing, onClick: () => emit('refresh') },
  ...(props.canCheckForChanges
    ? [{
        id: 'check', label: props.isCheckingForChanges ? 'Checking...' : 'Check for changes', icon: 'refresh' as const,
        busy: props.isCheckingForChanges, disabled: props.isCheckingForChanges,
        title: 'Checks the repository for new commits and builds the branch if there are any (scans the whole project)',
        onClick: () => emit('checkForChanges'),
      }]
    : []),
  { id: 'jenkins', label: 'Open in Jenkins', href: props.jobUrl, end: true },
]);
</script>

<template>
  <div class="branch-toolbar">
    <Toolbar :actions="actions" />
    <div v-if="message" class="toolbar-message" :class="'text-' + message.type">{{ message.text }}</div>

    <form v-if="showStartForm" class="start-form" @submit.prevent="emit('start')">
      <ParameterForm v-model="values" :parameters="parameters" :disabled="isStarting" />
      <div class="start-actions">
        <button type="submit" class="btn btn-primary" :disabled="isStarting">{{ isStarting ? 'Starting...' : 'Start build' }}</button>
        <button type="button" class="btn" :disabled="isStarting" @click="emit('cancelStart')">Cancel</button>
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
