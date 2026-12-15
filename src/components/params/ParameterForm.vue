<template>
  <div class="parameter-form">
    <div v-for="param in parameters" :key="param.name" class="param" :class="'param-' + kind(param)">
      <template v-if="kind(param) === 'boolean'">
        <label class="checkbox-label">
          <input type="checkbox" :disabled="disabled" :checked="values[param.name] === true"
                 @change="onCheckboxChange(param, $event)" />
          <span class="param-name">{{ param.name }}</span>
        </label>
      </template>

      <template v-else>
        <label class="param-name" :for="'param-' + param.name">{{ param.name }}</label>

        <SelectInput v-if="kind(param) === 'choice'" :id="'param-' + param.name" :disabled="disabled"
                     :model-value="String(values[param.name])" :options="param.choices ?? []"
                     @update:model-value="set(param.name, $event)" />

        <textarea v-else-if="kind(param) === 'text'" :id="'param-' + param.name" rows="3" :disabled="disabled"
                  :value="stringValueOf(param)" @input="onTextareaInput(param, $event)"></textarea>

        <input v-else :id="'param-' + param.name" :type="kind(param) === 'password' ? 'password' : 'text'" :disabled="disabled"
               :value="values[param.name]" @input="onTextInput(param, $event)" />
      </template>

      <small v-if="param.description" class="param-help">{{ param.description }}</small>
    </div>
  </div>
</template>

<script lang="ts" src="./ParameterForm.ts"></script>

<style scoped src="./ParameterForm.css"></style>
