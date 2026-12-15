<template>
  <div class="config-form">
    <div v-if="parsed.error" class="config-error">
      The XML is currently invalid, so the form can't be shown. Fix it in the XML tab.
      <pre>{{ parsed.error }}</pre>
    </div>

    <section v-for="section in visibleSections" :key="section.id" class="config-section">
      <h3>{{ section.title }}</h3>
      <p v-if="section.description" class="section-description">{{ section.description }}</p>

      <div v-for="field in section.fields" :key="field.id" class="config-field" :class="'field-' + field.type">
        <template v-if="field.type === 'checkbox'">
          <label class="checkbox-label">
            <input type="checkbox" :checked="booleanValueOf(field)"
                   @change="onCheckboxChange(field, $event)" />
            {{ field.label }}
          </label>
        </template>

        <template v-else>
          <label :for="'field-' + field.id">{{ field.label }}</label>

          <textarea v-if="field.type === 'textarea'" :id="'field-' + field.id" rows="3"
                    :placeholder="field.placeholder" :value="stringValueOf(field)"
                    @input="onTextareaInput(field, $event)"></textarea>

          <SelectInput editable v-else-if="field.type === 'text' && field.suggestionsKey"
                             :id="'field-' + field.id" :placeholder="field.placeholder"
                             :model-value="stringValueOf(field)"
                             :options="suggestions?.[field.suggestionsKey] ?? []"
                             @update:model-value="update(field, $event)" />
          <input v-else-if="field.type === 'text'" :id="'field-' + field.id" type="text"
                 :placeholder="field.placeholder" :value="stringValueOf(field)"
                 @input="onTextInput(field, $event)" />

          <input v-else-if="field.type === 'number'" :id="'field-' + field.id" type="number"
                 :min="field.min" :placeholder="field.placeholder" :value="valueOf(field) ?? ''"
                 @input="onNumberInput(field, $event)" />

          <SelectInput v-else-if="field.type === 'select'" :id="'field-' + field.id"
                       :model-value="stringValueOf(field)" :options="optionsOf(field)"
                       @update:model-value="update(field, $event)" />
        </template>

        <small v-if="field.help" class="field-help">{{ field.help }}</small>
      </div>
    </section>
  </div>
</template>

<script lang="ts" src="./ConfigForm.ts"></script>

<style scoped src="./ConfigForm.css"></style>
