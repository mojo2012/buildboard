<script setup lang="ts">
import { errorMessage } from '#app/utils/errors.ts';
import type { ConfigField, ConfigSchema, SelectOption } from '#app/config/schema.ts';
import { modifyConfigXml, parseConfigXml } from '#app/config/xml.ts';
import SelectInput from '#app/components/SelectInput.vue';
import { computed } from 'vue';

const props = defineProps<{
  schema: ConfigSchema;
  /** Autocomplete suggestions by key, supplied by the view */
  suggestions?: Record<string, (string | SelectOption)[]>;
}>();

// The config.xml is the single source of truth: fields read from it and write back into it
const xml = defineModel<string>({ required: true });

const parsed = computed(() => {
  try {
    return { root: parseConfigXml(xml.value).doc.documentElement, error: null };
  } catch (err) {
    return { root: null, error: errorMessage(err) };
  }
});

const visibleSections = computed(() => {
  const root = parsed.value.root;
  if (!root) return [];

  return props.schema.sections
    .filter(section => section.isAvailable?.(root) ?? true)
    .map(section => ({
      ...section,
      fields: section.fields.filter(field => field.isAvailable?.(root) ?? true),
    }))
    .filter(section => section.fields.length > 0);
});

function valueOf(field: ConfigField): unknown {
  return field.read(parsed.value.root!);
}

function update(field: ConfigField, value: unknown) {
  xml.value = modifyConfigXml(xml.value, root => (field.write as (root: Element, value: unknown) => void)(root, value));
}

function optionsOf(field: ConfigField & { type: 'select' }): SelectOption[] {
  return typeof field.options === 'function' ? field.options(parsed.value.root!) : field.options;
}

function onNumberInput(field: ConfigField, event: Event) {
  const raw = (event.target as HTMLInputElement).value;
  update(field, raw === '' ? null : Number(raw));
}
</script>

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
            <input type="checkbox" :checked="valueOf(field) as boolean"
                   @change="update(field, ($event.target as HTMLInputElement).checked)" />
            {{ field.label }}
          </label>
        </template>

        <template v-else>
          <label :for="'field-' + field.id">{{ field.label }}</label>

          <textarea v-if="field.type === 'textarea'" :id="'field-' + field.id" rows="3"
                    :placeholder="field.placeholder" :value="valueOf(field) as string"
                    @input="update(field, ($event.target as HTMLTextAreaElement).value)"></textarea>

          <SelectInput editable v-else-if="field.type === 'text' && field.suggestionsKey"
                             :id="'field-' + field.id" :placeholder="field.placeholder"
                             :model-value="valueOf(field) as string"
                             :options="props.suggestions?.[field.suggestionsKey] ?? []"
                             @update:model-value="update(field, $event)" />
          <input v-else-if="field.type === 'text'" :id="'field-' + field.id" type="text"
                 :placeholder="field.placeholder" :value="valueOf(field) as string"
                 @input="update(field, ($event.target as HTMLInputElement).value)" />

          <input v-else-if="field.type === 'number'" :id="'field-' + field.id" type="number"
                 :min="field.min" :placeholder="field.placeholder" :value="valueOf(field) ?? ''"
                 @input="onNumberInput(field, $event)" />

          <SelectInput v-else-if="field.type === 'select'" :id="'field-' + field.id"
                       :model-value="valueOf(field) as string" :options="optionsOf(field)"
                       @update:model-value="update(field, $event)" />
        </template>

        <small v-if="field.help" class="field-help">{{ field.help }}</small>
      </div>
    </section>
  </div>
</template>

<style scoped>
.config-section {
  margin-bottom: 1.5rem;
}

.config-section h3 {
  margin: 0 0 0.5rem;
  font-size: 1.05rem;
  border-bottom: 1px solid #ddd;
  padding-bottom: 0.25rem;
}

.section-description {
  margin: 0 0 0.5rem;
  color: #666;
  font-size: 0.9rem;
}

.config-field {
  display: grid;
  grid-template-columns: 16rem minmax(0, 36rem);
  column-gap: 1rem;
  align-items: center;
  margin-bottom: 0.6rem;
}

.config-field > label {
  font-weight: 500;
  color: #333;
}

.config-field.field-textarea > label {
  align-self: start;
  padding-top: 0.3rem;
}

.config-field.field-checkbox .checkbox-label {
  grid-column: 2;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
}

.field-help {
  grid-column: 2;
  color: #777;
  margin-top: 0.15rem;
}

/* Look of the controls: see style.css */
input[type="text"],
input[type="number"],
select,
textarea {
  width: 100%;
}

input[type="number"] {
  width: 10rem;
}


.config-error {
  color: var(--color-error);
  text-align: center;
  padding: 1rem 0;
}

.config-error pre {
  text-align: left;
  white-space: pre-wrap;
  font-size: 0.85rem;
}
/* Mobile: label above the control instead of beside it */
@media (max-width: 880px) {
  .config-field {
    grid-template-columns: 1fr;
    row-gap: 0.25rem;
  }
}
</style>
