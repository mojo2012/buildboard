<script setup lang="ts">
import SelectInput from '#app/components/SelectInput.vue';
import type { CheckResult } from '#app/composables/useKeyedCheck.ts';
import type { NewItemSelectOption, NewItemStep, NewItemTypeOption } from '#app/composables/useNewItemForm.ts';
import type { NewItemKind, NewItemType } from '#app/config/newItem.ts';
import { computed, onMounted, useTemplateRef } from 'vue';

/**
 * Assistant for creating a new item (type, then repository/name/folder, then a review),
 * shown as a modal dialog above the current page. Generic: the app shell owns the form
 * (useNewItemForm) and passes its state in as props/models; choosing a type, checking
 * the repository, creating the item and closing are events.
 */
const props = defineProps<{
  step: NewItemStep;
  kind: NewItemKind;
  itemType: Pick<NewItemType, 'label' | 'description' | 'usesBranch' | 'usesScriptPath'>;
  types: NewItemTypeOption[];
  /** The folder is fixed (opened for that folder): shown, but can't be changed */
  parentLocked?: boolean;
  folderOptions: NewItemSelectOption[];
  /** The chosen folder as shown in the review */
  parentLabel: string;
  /** Repository of the chosen type: required, optional or not applicable */
  repository: NewItemType['repository'];
  usesRepository: boolean;
  hasRepository: boolean;
  repositorySuggestions: string[];
  repositoryLoading: boolean;
  repositoryError: string | null;
  /** SSH URL offered instead of the entered HTTPS URL, if any */
  sshUrlSuggestion: string | null;
  /** Result of checking whether Jenkins can read the repository */
  accessCheck: CheckResult | null;
  credentialOptions: NewItemSelectOption[];
  credentialsLoading: boolean;
  credentialsError: string | null;
  /** Message shown below the name field */
  nameMessage: string | null;
  /** The name still is the one suggested from the repository */
  nameSuggested: boolean;
  detailsValid: boolean;
  /** Why "Next" is disabled on the details step */
  detailsHint: string | null;
  configXml: string;
  isCreating: boolean;
  createError: string | null;
}>();

const name = defineModel<string>('name', { required: true });
const parent = defineModel<string>('parent', { required: true });
const description = defineModel<string>('description', { required: true });
const repositoryUrl = defineModel<string>('repositoryUrl', { required: true });
const credentialsId = defineModel<string>('credentialsId', { required: true });
const scriptPath = defineModel<string>('scriptPath', { required: true });
const branch = defineModel<string>('branch', { required: true });
const periodicScan = defineModel<boolean>('periodicScan', { required: true });
const scanAfterCreate = defineModel<boolean>('scanAfterCreate', { required: true });

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'chooseType', kind: NewItemKind): void;
  (e: 'goTo', step: NewItemStep): void;
  (e: 'checkAccess'): void;
  (e: 'repositoryBlur'): void;
  /** The name was typed by the user (no longer suggested from the repository) */
  (e: 'nameInput'): void;
  /** Credentials were chosen by the user (no longer preselected) */
  (e: 'credentialsInput'): void;
  (e: 'create'): void;
}>();

const dialog = useTemplateRef<HTMLDialogElement>('dialog');

onMounted(() => dialog.value?.showModal());

/** Closing is blocked while the item is being created */
function close() {
  if (!props.isCreating) emit('close');
}

/** Escape key: the native dialog would close itself, the parent decides instead */
function onCancel(event: Event) {
  event.preventDefault();
  close();
}

const steps: Array<{ id: NewItemStep; label: string }> = [
  { id: 'type', label: 'Type' },
  { id: 'details', label: 'Details' },
  { id: 'review', label: 'Review' },
];
const stepIndex = computed(() => steps.findIndex(s => s.id === props.step));
</script>

<template>
  <dialog ref="dialog" class="new-item-dialog" aria-labelledby="new-item-title" @cancel="onCancel" @click.self="close">
    <header class="dialog-header">
      <h2 id="new-item-title">New item</h2>
      <button type="button" class="close-button" title="Cancel" aria-label="Cancel" :disabled="isCreating" @click="close">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
        </svg>
      </button>
    </header>

    <div class="dialog-body">

      <!-- Step indicator; completed steps can be revisited -->
      <ol class="stepper">
        <li v-for="(s, index) in steps" :key="s.id"
            :class="{ active: s.id === step, done: index < stepIndex }">
          <button type="button" :disabled="index >= stepIndex" @click="emit('goTo', s.id)">
            <span class="step-number">{{ index + 1 }}</span>
            <span class="step-label">{{ s.label }}</span>
          </button>
        </li>
      </ol>

      <!-- Step 1: type -->
      <div v-if="step === 'type'" class="type-list" role="radiogroup" aria-label="Type">
        <button v-for="type in types" :key="type.kind" type="button" class="type-card"
                role="radio" :aria-checked="type.kind === kind" :class="{ selected: type.kind === kind && !type.missingPlugin }"
                :disabled="type.missingPlugin !== null"
                @click="emit('chooseType', type.kind)">
          <svg class="type-icon" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
            <!-- Branches -->
            <g v-if="type.kind === 'multibranch'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
              <circle cx="6" cy="5" r="2" /><circle cx="6" cy="19" r="2" /><circle cx="18" cy="8" r="2" />
              <path d="M6 7v10M18 10c0 4-6 3-11.5 7" />
            </g>
            <!-- Pipeline stages -->
            <g v-else-if="type.kind === 'pipeline'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
              <circle cx="4.5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="19.5" cy="12" r="2" />
              <path d="M6.5 12h3.5M14 12h3.5" />
            </g>
            <!-- Gear -->
            <g v-else-if="type.kind === 'freestyle'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />
            </g>
            <!-- Folder -->
            <path v-else d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
                  fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" />
          </svg>
          <span class="type-text">
            <strong>{{ type.label }}</strong>
            <small>{{ type.description }}</small>
            <small v-if="type.missingPlugin" class="type-missing">
              Requires the {{ type.missingPlugin }} plugin, which isn't installed.
            </small>
          </span>
        </button>
      </div>

      <!-- Step 2: details -->
      <form v-else-if="step === 'details'" class="details-form" novalidate @submit.prevent="emit('goTo', 'review')">
        <p class="step-intro">{{ itemType.label }}: {{ itemType.description }}</p>

        <template v-if="usesRepository">
          <h3>Source</h3>
          <div class="field">
            <label for="new-repository">Repository URL<span v-if="repository === 'optional'" class="optional"> (optional)</span></label>
            <div>
              <div class="input-with-button">
                <SelectInput id="new-repository" v-model="repositoryUrl" editable
                           :options="repositorySuggestions" :loading="repositoryLoading"
                           placeholder="git@ssh.bitbucket.org:efriends-at/repository.git"
                           :aria-invalid="!!(repositoryUrl && repositoryError)" @blur="emit('repositoryBlur')" />
                <button type="button" class="btn" :disabled="!hasRepository || !!repositoryError || accessCheck?.status === 'checking'"
                        @click="emit('checkAccess')">
                  {{ accessCheck?.status === 'checking' ? 'Checking...' : 'Check access' }}
                </button>
              </div>
              <small v-if="repositoryUrl && repositoryError" class="field-error">{{ repositoryError }}</small>
              <small v-else-if="accessCheck?.status === 'ok'" class="field-ok">✓ Jenkins can access the repository.</small>
              <small v-else-if="accessCheck?.status === 'error'" class="field-error pre">{{ accessCheck.message }}</small>
              <small v-if="sshUrlSuggestion" class="field-help">
                The selected credentials are an SSH key, which needs an SSH URL.
                <button type="button" class="link-button" @click="repositoryUrl = sshUrlSuggestion!">Use {{ sshUrlSuggestion }}</button>
              </small>
            </div>
          </div>

          <div class="field">
            <label for="new-credentials">Credentials</label>
            <div>
              <SelectInput id="new-credentials" v-model="credentialsId" editable :disabled="!hasRepository" :loading="credentialsLoading"
                           :options="credentialOptions"
                           @update:model-value="emit('credentialsInput')" />
              <small v-if="credentialsError" class="field-error">Failed to load credentials: {{ credentialsError }}</small>
            </div>
          </div>

          <div v-if="itemType.usesBranch" class="field">
            <label for="new-branch">Branch</label>
            <div>
              <input id="new-branch" v-model="branch" type="text" class="short" :disabled="!hasRepository" spellcheck="false" />
            </div>
          </div>

          <div v-if="itemType.usesScriptPath" class="field">
            <label for="new-script">Jenkinsfile path</label>
            <div>
              <input id="new-script" v-model="scriptPath" type="text" spellcheck="false" />
              <small class="field-help">Path of the pipeline script in the repository.</small>
            </div>
          </div>

          <div v-if="kind === 'multibranch'" class="field">
            <span></span>
            <label class="checkbox-label">
              <input v-model="periodicScan" type="checkbox" />
              Scan for new and deleted branches once a day
            </label>
          </div>
        </template>

        <h3>General</h3>
        <div class="field">
          <label for="new-name">Name</label>
          <div>
            <input id="new-name" v-model="name" type="text" autocomplete="off" spellcheck="false"
                   :aria-invalid="!!nameMessage" @input="emit('nameInput')" />
            <small v-if="nameMessage" class="field-error">{{ nameMessage }}</small>
            <small v-else-if="nameSuggested" class="field-help">Suggested from the repository name.</small>
          </div>
        </div>

        <div class="field">
          <label for="new-parent">Folder</label>
          <div>
            <SelectInput id="new-parent" v-model="parent" :disabled="parentLocked"
                         :options="folderOptions" />
            <small v-if="parentLocked" class="field-help">Created in this folder (opened from its menu).</small>
          </div>
        </div>

        <div class="field">
          <label for="new-description">Description<span class="optional"> (optional)</span></label>
          <div>
            <textarea id="new-description" v-model="description" rows="2"></textarea>
          </div>
        </div>

        <div class="wizard-actions">
          <button type="button" class="btn" @click="emit('goTo', 'type')">Back</button>
          <span v-if="detailsHint" class="actions-hint">{{ detailsHint }}</span>
          <button type="submit" class="btn btn-primary" :disabled="!detailsValid">Next</button>
        </div>
      </form>

      <!-- Step 3: review -->
      <div v-else class="review">
        <dl class="summary">
          <dt>Type</dt>
          <dd>{{ itemType.label }}</dd>
          <dt>Name</dt>
          <dd>{{ name }}</dd>
          <dt>Folder</dt>
          <dd>{{ parentLabel }}</dd>
          <template v-if="hasRepository">
            <dt>Repository</dt>
            <dd>
              <code>{{ repositoryUrl }}</code>
              <span v-if="accessCheck?.status === 'checking'" class="muted"> – checking access...</span>
              <span v-else-if="accessCheck?.status === 'ok'" class="field-ok"> – accessible ✓</span>
            </dd>
            <dt>Credentials</dt>
            <dd>{{ credentialsId || '— none —' }}</dd>
            <template v-if="itemType.usesBranch">
              <dt>Branch</dt>
              <dd>{{ branch }}</dd>
            </template>
          </template>
          <template v-if="itemType.usesScriptPath">
            <dt>Jenkinsfile</dt>
            <dd><code>{{ scriptPath || 'Jenkinsfile' }}</code></dd>
          </template>
          <template v-if="description.trim()">
            <dt>Description</dt>
            <dd class="pre">{{ description.trim() }}</dd>
          </template>
        </dl>

        <div v-if="accessCheck?.status === 'error'" class="message message-warning">
          <strong>Jenkins can't access the repository</strong> with these credentials.
          You can still create the project and fix the source later.
          <pre>{{ accessCheck.message }}</pre>
        </div>

        <label v-if="kind === 'multibranch'" class="checkbox-label scan-option">
          <input v-model="scanAfterCreate" type="checkbox" />
          <span>
            Scan the repository right away
            <small>The first scan builds every branch that contains a Jenkinsfile.</small>
          </span>
        </label>

        <p v-if="kind === 'freestyle'" class="muted">
          Build steps of freestyle projects are configured in Jenkins after creating the project.
        </p>

        <details class="xml-preview">
          <summary>config.xml</summary>
          <pre>{{ configXml }}</pre>
        </details>

        <div v-if="createError" class="message message-error">Failed to create the project: {{ createError }}</div>

        <div class="wizard-actions">
          <button type="button" class="btn" :disabled="isCreating" @click="emit('goTo', 'details')">Back</button>
          <button type="button" class="btn btn-primary" :disabled="isCreating || !detailsValid" @click="emit('create')">
            {{ isCreating ? 'Creating...' : 'Create' }}
          </button>
        </div>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
/* ----- Dialog ----- */

.new-item-dialog {
  width: min(52rem, calc(100vw - 2rem));
  max-height: calc(100vh - 4rem);
  padding: 0;
  border: none;
  border-radius: 8px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25);
  color: #222;
  background: white;
  text-align: left;
}

/* Header stays visible, the body scrolls */
.new-item-dialog[open] {
  display: flex;
  flex-direction: column;
}

.new-item-dialog::backdrop {
  background: rgba(0, 0, 0, 0.35);
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem 1rem 0.75rem 1.5rem;
  border-bottom: 1px solid var(--color-grey-light);
}

.dialog-header h2 {
  margin: 0;
  font-size: 1.25rem;
}

.close-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: #555;
}

.close-button:hover:not(:disabled) {
  background: rgba(0, 0, 0, 0.08);
}

.close-button:disabled {
  opacity: 0.4;
  cursor: default;
}

.dialog-body {
  overflow-y: auto;
  padding: 1.25rem 1.5rem 1.5rem;
}

h3 {
  margin: 1.25rem 0 0.75rem;
  font-size: 1.05rem;
  border-bottom: 1px solid #ddd;
  padding-bottom: 0.25rem;
}

/* ----- Stepper ----- */

.stepper {
  display: flex;
  gap: 0.25rem;
  list-style: none;
  /* The buttons' padding (for the hover background) is pulled back, so the first circle lines up with the heading */
  margin: 0 0 1.5rem -0.4rem;
  padding: 0;
}

.stepper li {
  display: flex;
  align-items: center;
}

.stepper li + li::before {
  content: "";
  width: 2.5rem;
  height: 1px;
  margin-right: 0.25rem;
  background: #ccc;
}

.stepper button {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.2rem 0.4rem;
  border: none;
  border-radius: 4px;
  background: transparent;
  font: inherit;
  color: #888;
  cursor: pointer;
}

.stepper button:disabled {
  cursor: default;
}

.stepper li.done button:hover {
  background: rgba(0, 0, 0, 0.06);
}

.step-number {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.625rem;
  height: 1.625rem;
  border-radius: 50%;
  border: 1px solid #bbb;
  box-sizing: border-box;
  font-size: 0.85rem;
  /* Optically centered digits: no extra line spacing, equal-width figures ("1" isn't shifted right) */
  line-height: 1;
  font-variant-numeric: tabular-nums;
}

.stepper li.active button {
  color: #222;
  font-weight: 600;
}

.stepper li.active .step-number {
  background: var(--primary-color);
  border-color: var(--primary-border-color);
  color: var(--primary-text-color);
}

.stepper li.done button {
  color: #444;
}

.stepper li.done .step-number {
  background: #222;
  border-color: #222;
  color: white;
}

/* Mobile: the stepper fits the dialog width; only the active step keeps its label */
@media (max-width: 880px) {
  .stepper {
    margin-left: 0;
  }

  .stepper li {
    min-width: 0;
  }

  .stepper li + li {
    flex: 1;
  }

  .stepper li + li::before {
    flex: 1;
    width: auto;
    min-width: 0.75rem;
  }

  .stepper button {
    padding: 0.2rem;
    white-space: nowrap;
  }

  .stepper li:not(.active) .step-label {
    display: none;
  }

  .dialog-body {
    padding: 1rem;
  }

  .type-list {
    grid-template-columns: 1fr;
  }
}

/* ----- Type cards ----- */

.type-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr));
  gap: 0.75rem;
}

.type-card {
  display: flex;
  align-items: flex-start;
  gap: 0.9rem;
  padding: 0.9rem 1rem;
  border: 1px solid #ccc;
  border-radius: 6px;
  background: white;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.type-card:hover {
  border-color: #999;
  background: var(--primary-background-color);
}

.type-card:disabled {
  cursor: default;
  opacity: 0.6;
  background: white;
  border-color: #ccc;
}

.type-missing {
  color: var(--color-error);
}

.type-card.selected {
  border-color: var(--primary-border-color);
  box-shadow: 0 0 0 1px var(--primary-border-color);
}

.type-icon {
  flex: 0 0 auto;
  color: #333;
  margin-top: 0.1rem;
}

.type-text {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.type-text small {
  color: #666;
  line-height: 1.35;
}

/* ----- Details form ----- */

.step-intro {
  margin: 0;
  color: #666;
}

.field {
  display: grid;
  grid-template-columns: 11rem minmax(0, 1fr);
  column-gap: 1rem;
  align-items: start;
  margin-bottom: 0.75rem;
}

.field > label:not(.checkbox-label) {
  font-weight: 500;
  color: #333;
  /* Vertically centered with the first line of the control */
  line-height: var(--control-height);
}

.field > div {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.optional {
  font-weight: normal;
  color: #888;
}

/* Look of the controls: see style.css */
input[type="text"],
select,
textarea {
  width: 100%;
}

input.short {
  max-width: 16rem;
}

.input-with-button {
  display: flex;
  gap: 0.5rem;
}

.input-with-button > :first-child {
  flex: 1;
  min-width: 0;
}

.input-with-button .btn {
  white-space: nowrap;
  height: var(--control-height);
  padding-top: 0;
  padding-bottom: 0;
}

.checkbox-label {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  cursor: pointer;
}

.checkbox-label input {
  margin-top: 0.25rem;
}

.field-help,
.muted {
  color: #777;
}

.field-error {
  color: var(--color-error);
}

.field-ok {
  color: #2e7d32;
}

.pre {
  white-space: pre-wrap;
}

.link-button {
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  color: var(--color-link);
  cursor: pointer;
  word-break: break-all;
  text-align: left;
}

.link-button:hover {
  text-decoration: underline;
}

/* ----- Review ----- */

.summary {
  display: grid;
  grid-template-columns: max-content 1fr;
  column-gap: 1.5rem;
  row-gap: 0.4rem;
  margin: 0 0 1rem;
}

.summary dt {
  color: #666;
}

.summary dd {
  margin: 0;
  word-break: break-word;
}

.scan-option {
  margin: 1rem 0;
}

.scan-option small {
  display: block;
  color: #777;
}

.xml-preview {
  margin: 1rem 0;
}

.xml-preview summary {
  cursor: pointer;
  color: #555;
}

.xml-preview pre {
  max-height: 20rem;
  overflow: auto;
  padding: 0.75rem;
  background: #f6f6f6;
  border: 1px solid #e3e3e3;
  border-radius: 4px;
  font-size: 0.8rem;
}

.message pre {
  white-space: pre-wrap;
  font-size: 0.8rem;
  margin: 0.5rem 0 0;
}

/* ----- Actions ----- */

.wizard-actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 1.5rem;
}

.wizard-actions .btn-primary {
  margin-left: auto;
}

.actions-hint {
  margin-left: auto;
  color: #888;
  font-size: 0.9rem;
}

.actions-hint + .btn-primary {
  margin-left: 0;
}

/* Mobile: label above the control instead of beside it */
@media (max-width: 880px) {
  .field {
    grid-template-columns: 1fr;
    row-gap: 0.25rem;
  }
}
</style>
