<script setup lang="ts">
import SelectInput from '#app/components/SelectInput.vue';
import { HttpError } from '#app/api/HttpError.ts';
import type { JenkinsCredential } from '#app/api/JenkinsApi.ts';
import { notifyActivityChanged } from '#app/composables/useActivitySignal.ts';
import { listFolders, reloadItemTree } from '#app/composables/useItemTree.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { useRepositorySuggestions } from '#app/composables/useRepositorySuggestions.ts';
import { useKeyedCheck } from '#app/composables/useKeyedCheck.ts';
import {
  buildNewItemXml,
  isRepositoryCredential,
  isSshCredential,
  isSshUrl,
  missingPlugin,
  newItemTypes,
  repositoryMode,
  suggestCredentials,
  validateItemName,
  validateRepositoryUrl,
  type InstalledPlugins,
  type NewItemKind,
  type NewItemOptions,
} from '#app/config/newItem.ts';
import { itemRoute } from '#app/routing/itemRoutes.ts';
import { errorMessage } from '#app/utils/errors.ts';
import { normalizeRepositoryUrl, repositoryName, toSshUrl } from '#app/utils/gitLinks.ts';
import { displayPath } from '#app/utils/itemNames.ts';
import { readStored, writeStored } from '#app/utils/storage.ts';
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue';
import { useRouter } from 'vue-router';

/**
 * Assistant for creating a new item (type, then repository/name/folder, then a review),
 * shown as a modal dialog above the current page.
 */
const props = defineProps<{
  /** Preselected folder (full name); "" is the Jenkins root */
  parent?: string;
  /** The folder is fixed (opened for that folder): shown, but can't be changed */
  parentLocked?: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const router = useRouter();
const jenkins = useJenkinsApi();
const dialog = useTemplateRef<HTMLDialogElement>('dialog');

onMounted(() => dialog.value?.showModal());

/** Closing is blocked while the item is being created */
function close() {
  if (!isCreating.value) emit('close');
}

/** Escape key: the native dialog would close itself, the parent decides instead */
function onCancel(event: Event) {
  event.preventDefault();
  close();
}

type Step = 'type' | 'details' | 'review';
const steps: Array<{ id: Step; label: string }> = [
  { id: 'type', label: 'Type' },
  { id: 'details', label: 'Details' },
  { id: 'review', label: 'Review' },
];
const step = ref<Step>('type');
const stepIndex = computed(() => steps.findIndex(s => s.id === step.value));

/* ----- Form state ----- */

const kind = ref<NewItemKind>('multibranch');
const itemType = computed(() => newItemTypes.find(t => t.kind === kind.value)!);

/* ----- Installed plugins: types whose plugins are missing can't be chosen ----- */

const installedPlugins = ref<InstalledPlugins>({ git: true });

Promise.all([jenkins.getCreatableItemClasses(), jenkins.isGitPluginInstalled()])
  .then(([itemClasses, git]) => (installedPlugins.value = { itemClasses, git }));

/** Repository of the chosen type; none without the Git plugin */
const repository = computed(() => repositoryMode(itemType.value, installedPlugins.value));

const folders = computed(() => listFolders());
const parent = ref(folders.value.some(f => f.fullName === props.parent) ? props.parent! : '');
const name = ref('');
/** The name was typed by the user (and is no longer suggested from the repository) */
const nameEdited = ref(false);
const description = ref('');
const repositoryUrl = ref('');
const { suggestions: repositorySuggestions, loading: repositoryLoading } = useRepositorySuggestions();
const credentialsId = ref('');
const credentialsEdited = ref(false);
const scriptPath = ref('Jenkinsfile');
const branch = ref('main');
const periodicScan = ref(true);
const scanAfterCreate = ref(true);

const usesRepository = computed(() => repository.value !== 'none');
const hasRepository = computed(() => usesRepository.value && repositoryUrl.value.trim() !== '');
const fullName = computed(() => (parent.value ? `${parent.value}/` : '') + name.value.trim());

/* ----- Credentials ----- */

const credentials = ref<JenkinsCredential[]>([]);
const credentialsError = ref<string | null>(null);
const credentialsLoading = ref(true);

const repositoryCredentials = computed(() => credentials.value.filter(isRepositoryCredential));

/** Credentials used last, per kind of URL, as the default for the next project */
const LAST_CREDENTIALS_KEY = 'buildboard.newItem.credentials';
const lastUsedCredentials = (ssh: boolean) => readStored<Record<string, string>>(LAST_CREDENTIALS_KEY, {})[ssh ? 'ssh' : 'https'];

function rememberCredentials(ssh: boolean, id: string) {
  writeStored(LAST_CREDENTIALS_KEY, { ...readStored(LAST_CREDENTIALS_KEY, {}), [ssh ? 'ssh' : 'https']: id });
}

/** Preselects credentials matching the URL, unless the user chose some */
function preselectCredentials() {
  if (credentialsEdited.value || !repositoryUrl.value.trim()) return;
  credentialsId.value = suggestCredentials(repositoryCredentials.value, repositoryUrl.value, lastUsedCredentials(isSshUrl(repositoryUrl.value)));
}

jenkins.getCredentials()
  .then(list => {
    credentials.value = list;
    preselectCredentials();
  })
  .catch(err => (credentialsError.value = err instanceof HttpError && err.status === 404
    ? 'The Credentials plugin isn\'t installed, so no credentials can be chosen.'
    : errorMessage(err)))
  .finally(() => { credentialsLoading.value = false; });

/* ----- Repository ----- */

const repositoryError = computed(() => {
  if (!usesRepository.value) return null;
  if (!repositoryUrl.value.trim()) return repository.value === 'required' ? validateRepositoryUrl('') : null;
  return validateRepositoryUrl(repositoryUrl.value);
});

/** HTTPS URL of a known host while SSH key credentials are selected: offer the SSH URL */
const sshUrlSuggestion = computed(() =>
  hasRepository.value && !isSshUrl(repositoryUrl.value) && isSshCredential(credentials.value.find(c => c.id === credentialsId.value))
    ? toSshUrl(repositoryUrl.value)
    : null
);

watch(repositoryUrl, (url) => {
  if (!nameEdited.value) name.value = url.trim() ? repositoryName(url) : '';
  preselectCredentials();
});

/** Web URLs copied from the browser become clone URLs */
function onRepositoryBlur() {
  repositoryUrl.value = normalizeRepositoryUrl(repositoryUrl.value);
}

/** Whether Jenkins can read the repository; the result belongs to the URL and credentials it was made for */
const accessCheck = useKeyedCheck(
  () => `${repositoryUrl.value.trim()}\n${credentialsId.value}`,
  () => jenkins.checkGitRepository(repositoryUrl.value.trim(), credentialsId.value),
  (err) => ({ status: 'error', message: `The check failed: ${errorMessage(err)}` })
);
const currentAccessCheck = accessCheck.current;

function checkAccess() {
  if (hasRepository.value && !repositoryError.value) accessCheck.run();
}

/* ----- Name ----- */

const nameError = computed(() => validateItemName(name.value));
/** Server-side check (name already taken, ...), debounced while typing */
const nameCheck = useKeyedCheck(
  () => fullName.value,
  () => jenkins.checkItemName(parent.value, name.value.trim()),
  // Not decisive: Jenkins checks the name again when creating
  () => ({ status: 'ok' })
);
const currentNameCheck = nameCheck.current;
let nameCheckTimer: ReturnType<typeof setTimeout> | undefined;

watch(fullName, () => {
  clearTimeout(nameCheckTimer);
  if (nameError.value) return;
  nameCheck.markChecking();
  nameCheckTimer = setTimeout(nameCheck.run, 350);
});

onUnmounted(() => clearTimeout(nameCheckTimer));

/** Message shown below the name field (only once the user typed something) */
const nameMessage = computed(() => {
  if (!name.value && !nameEdited.value) return null;
  return nameError.value ?? (currentNameCheck.value?.status === 'error' ? currentNameCheck.value.message : null);
});

/* ----- Steps ----- */

const detailsValid = computed(() =>
  !nameError.value &&
  currentNameCheck.value?.status === 'ok' &&
  !repositoryError.value
);

/** Why "Next" is disabled on the details step */
const detailsHint = computed(() => {
  if (repositoryError.value && repositoryUrl.value.trim()) return null; // shown at the field
  if (!repositoryUrl.value.trim() && repository.value === 'required') return 'Enter the repository URL.';
  if (nameError.value) return name.value ? null : 'Enter a name.';
  if (currentNameCheck.value?.status !== 'ok' && !nameMessage.value) return 'Checking the name...';
  return null;
});

function chooseType(next: NewItemKind) {
  if (missingPlugin(newItemTypes.find(t => t.kind === next)!, installedPlugins.value)) return;
  kind.value = next;
  step.value = 'details';
}

function goTo(target: Step) {
  if (target === 'review') {
    if (!detailsValid.value) return;
    // Check access once, so the review can show whether Jenkins can read the repository
    if (hasRepository.value && !currentAccessCheck.value) checkAccess();
  }
  step.value = target;
}

/* ----- Create ----- */

const options = computed<NewItemOptions>(() => ({
  kind: kind.value,
  description: description.value.trim(),
  repositoryUrl: hasRepository.value ? repositoryUrl.value.trim() : '',
  credentialsId: hasRepository.value ? credentialsId.value : '',
  scriptPath: scriptPath.value,
  branch: branch.value,
  periodicScan: periodicScan.value,
}));

const configXml = computed(() => buildNewItemXml(options.value));
const isCreating = ref(false);
const createError = ref<string | null>(null);

async function create() {
  if (!detailsValid.value || isCreating.value) return;

  isCreating.value = true;
  createError.value = null;

  try {
    // Jenkins only answers "400" for invalid names, so check once more for a readable message
    const nameProblem = await jenkins.checkItemName(parent.value, name.value.trim()).catch(() => null);
    if (nameProblem) throw new Error(nameProblem);

    const created = await jenkins.createItem(parent.value, name.value.trim(), configXml.value);

    if (hasRepository.value && credentialsId.value) rememberCredentials(isSshUrl(repositoryUrl.value), credentialsId.value);

    if (kind.value === 'multibranch' && scanAfterCreate.value) {
      await jenkins.scanMultibranchProject(created).catch(err => console.error('Scan failed to start', err));
      notifyActivityChanged();
    }

    await reloadItemTree(jenkins, created).catch(err => console.error('Failed to reload the tree', err));
    isCreating.value = false;
    emit('close');
    await router.push(itemRoute(created));
  } catch (err) {
    createError.value = errorMessage(err);
  } finally {
    isCreating.value = false;
  }
}

const folderLabel = (fullName: string) => displayPath(fullName);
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
          <button type="button" :disabled="index >= stepIndex" @click="goTo(s.id)">
            <span class="step-number">{{ index + 1 }}</span>
            <span class="step-label">{{ s.label }}</span>
          </button>
        </li>
      </ol>

      <!-- Step 1: type -->
      <div v-if="step === 'type'" class="type-list" role="radiogroup" aria-label="Type">
        <button v-for="type in newItemTypes" :key="type.kind" type="button" class="type-card"
                role="radio" :aria-checked="type.kind === kind" :class="{ selected: type.kind === kind && !missingPlugin(type, installedPlugins) }"
                :disabled="missingPlugin(type, installedPlugins) !== null"
                @click="chooseType(type.kind)">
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
            <small v-if="missingPlugin(type, installedPlugins)" class="type-missing">
              Requires the {{ missingPlugin(type, installedPlugins) }} plugin, which isn't installed.
            </small>
          </span>
        </button>
      </div>

      <!-- Step 2: details -->
      <form v-else-if="step === 'details'" class="details-form" novalidate @submit.prevent="goTo('review')">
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
                           :aria-invalid="!!(repositoryUrl && repositoryError)" @blur="onRepositoryBlur" />
                <button type="button" class="btn" :disabled="!hasRepository || !!repositoryError || currentAccessCheck?.status === 'checking'"
                        @click="checkAccess">
                  {{ currentAccessCheck?.status === 'checking' ? 'Checking...' : 'Check access' }}
                </button>
              </div>
              <small v-if="repositoryUrl && repositoryError" class="field-error">{{ repositoryError }}</small>
              <small v-else-if="currentAccessCheck?.status === 'ok'" class="field-ok">✓ Jenkins can access the repository.</small>
              <small v-else-if="currentAccessCheck?.status === 'error'" class="field-error pre">{{ currentAccessCheck.message }}</small>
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
                           :options="[{ value: '', label: '— none —' }, ...repositoryCredentials.map((c) => ({ value: c.id, label: c.displayName }))]"
                           @update:model-value="credentialsEdited = true" />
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
                   :aria-invalid="!!nameMessage" @input="nameEdited = true" />
            <small v-if="nameMessage" class="field-error">{{ nameMessage }}</small>
            <small v-else-if="!nameEdited && name && hasRepository" class="field-help">Suggested from the repository name.</small>
          </div>
        </div>

        <div class="field">
          <label for="new-parent">Folder</label>
          <div>
            <SelectInput id="new-parent" v-model="parent" :disabled="parentLocked"
                         :options="[{ value: '', label: 'Jenkins (top level)' }, ...folders.map((folder) => ({ value: folder.fullName, label: folderLabel(folder.fullName) }))]" />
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
          <button type="button" class="btn" @click="step = 'type'">Back</button>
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
          <dd>{{ parent ? folderLabel(parent) : 'Jenkins (top level)' }}</dd>
          <template v-if="hasRepository">
            <dt>Repository</dt>
            <dd>
              <code>{{ repositoryUrl }}</code>
              <span v-if="currentAccessCheck?.status === 'checking'" class="muted"> – checking access...</span>
              <span v-else-if="currentAccessCheck?.status === 'ok'" class="field-ok"> – accessible ✓</span>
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

        <div v-if="currentAccessCheck?.status === 'error'" class="message message-warning">
          <strong>Jenkins can't access the repository</strong> with these credentials.
          You can still create the project and fix the source later.
          <pre>{{ currentAccessCheck.message }}</pre>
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
          <button type="button" class="btn" :disabled="isCreating" @click="step = 'details'">Back</button>
          <button type="button" class="btn btn-primary" :disabled="isCreating || !detailsValid" @click="create">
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
