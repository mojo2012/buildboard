<script setup lang="ts">
import type { JenkinsParameterDefinition, JenkinsParameterValues } from '#app/api/JenkinsApi.ts';

/**
 * Form for Jenkins parameter definitions. Used for build parameters (starting a build)
 * as well as for input steps of a running pipeline, since Jenkins uses the same
 * parameter types for both.
 */
defineProps<{
  parameters: JenkinsParameterDefinition[];
  disabled?: boolean;
}>();

const values = defineModel<JenkinsParameterValues>({ required: true });

function set(name: string, value: string | boolean) {
  values.value = { ...values.value, [name]: value };
}
</script>

<script lang="ts">
/** Form field for a Jenkins parameter type ("BooleanParameterDefinition", ...) */
function kind(param: JenkinsParameterDefinition): 'boolean' | 'choice' | 'text' | 'password' | 'string' {
  if (param.type.startsWith('Boolean')) return 'boolean';
  if (param.type.startsWith('Choice')) return 'choice';
  if (param.type.startsWith('Text')) return 'text';
  if (param.type.startsWith('Password')) return 'password';
  return 'string';
}

/** Initial form values from the parameter defaults */
export function defaultParameterValues(parameters: JenkinsParameterDefinition[]): JenkinsParameterValues {
  return Object.fromEntries(parameters.map(p => {
    switch (kind(p)) {
      case 'boolean':
        return [p.name, p.defaultValue === true || p.defaultValue === 'true'];
      case 'choice':
        return [p.name, String(p.defaultValue ?? p.choices?.[0] ?? '')];
      default:
        return [p.name, String(p.defaultValue ?? '')];
    }
  }));
}
</script>

<template>
  <div class="parameter-form">
    <div v-for="param in parameters" :key="param.name" class="param" :class="'param-' + kind(param)">
      <template v-if="kind(param) === 'boolean'">
        <label class="checkbox-label">
          <input type="checkbox" :disabled="disabled" :checked="values[param.name] === true"
                 @change="set(param.name, ($event.target as HTMLInputElement).checked)" />
          <span class="param-name">{{ param.name }}</span>
        </label>
      </template>

      <template v-else>
        <label class="param-name" :for="'param-' + param.name">{{ param.name }}</label>

        <select v-if="kind(param) === 'choice'" :id="'param-' + param.name" :disabled="disabled"
                :value="values[param.name]" @change="set(param.name, ($event.target as HTMLSelectElement).value)">
          <option v-for="choice in param.choices ?? []" :key="choice" :value="choice">{{ choice }}</option>
        </select>

        <textarea v-else-if="kind(param) === 'text'" :id="'param-' + param.name" rows="3" :disabled="disabled"
                  :value="values[param.name] as string" @input="set(param.name, ($event.target as HTMLTextAreaElement).value)"></textarea>

        <input v-else :id="'param-' + param.name" :type="kind(param) === 'password' ? 'password' : 'text'" :disabled="disabled"
               :value="values[param.name]" @input="set(param.name, ($event.target as HTMLInputElement).value)" />
      </template>

      <small v-if="param.description" class="param-help">{{ param.description }}</small>
    </div>
  </div>
</template>

<style scoped>
.param {
  display: grid;
  grid-template-columns: 16rem minmax(0, 30rem);
  column-gap: 1rem;
  align-items: center;
  margin-bottom: 0.6rem;
}

.param-name {
  font-family: monospace, monospace;
  font-size: 0.9rem;
  color: #333;
  word-break: break-all;
}

.param-text > .param-name {
  align-self: start;
  padding-top: 0.3rem;
}

.checkbox-label {
  grid-column: 1 / span 2;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
}

.param-help {
  grid-column: 2;
  color: #777;
  margin-top: 0.15rem;
}

.param-boolean .param-help {
  grid-column: 1 / span 2;
  padding-left: 1.6rem;
  margin-top: 0;
}

/* Look of the controls: see style.css */
input[type="text"],
input[type="password"],
select,
textarea {
  width: 100%;
}
/* Mobile: label above the control instead of beside it */
@media (max-width: 768px) {
  .param {
    grid-template-columns: 1fr;
    row-gap: 0.25rem;
  }
}
</style>
