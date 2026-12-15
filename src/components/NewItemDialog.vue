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
          <button type="button" :disabled="index >= stepIndex" @click="$emit('goTo', s.id)">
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
                @click="$emit('chooseType', type.kind)">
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
      <form v-else-if="step === 'details'" class="details-form" novalidate @submit.prevent="$emit('goTo', 'review')">
        <p class="step-intro">{{ itemType.label }}: {{ itemType.description }}</p>

        <template v-if="usesRepository">
          <h3>Source</h3>
          <div class="field">
            <label for="new-repository">Repository URL<span v-if="repository === 'optional'" class="optional"> (optional)</span></label>
            <div>
              <div class="input-with-button">
                <SelectInput id="new-repository" v-model="repositoryUrlModel" editable
                           :options="repositorySuggestions" :loading="repositoryLoading"
                           placeholder="git@ssh.bitbucket.org:efriends-at/repository.git"
                           :aria-invalid="!!(repositoryUrlModel && repositoryError)" @blur="$emit('repositoryBlur')" />
                <button type="button" class="btn" :disabled="!hasRepository || !!repositoryError || accessCheck?.status === 'checking'"
                        @click="$emit('checkAccess')">
                  {{ accessCheck?.status === 'checking' ? 'Checking...' : 'Check access' }}
                </button>
              </div>
              <small v-if="repositoryUrlModel && repositoryError" class="field-error">{{ repositoryError }}</small>
              <small v-else-if="accessCheck?.status === 'ok'" class="field-ok">✓ Jenkins can access the repository.</small>
              <small v-else-if="accessCheck?.status === 'error'" class="field-error pre">{{ accessCheck.message }}</small>
              <small v-if="sshUrlSuggestion" class="field-help">
                The selected credentials are an SSH key, which needs an SSH URL.
                <button type="button" class="link-button" @click="useSshUrl">Use {{ sshUrlSuggestion }}</button>
              </small>
            </div>
          </div>

          <div class="field">
            <label for="new-credentials">Credentials</label>
            <div>
              <SelectInput id="new-credentials" v-model="credentialsIdModel" editable :disabled="!hasRepository" :loading="credentialsLoading"
                           :options="credentialOptions"
                           @update:model-value="$emit('credentialsInput')" />
              <small v-if="credentialsError" class="field-error">Failed to load credentials: {{ credentialsError }}</small>
            </div>
          </div>

          <div v-if="itemType.usesBranch" class="field">
            <label for="new-branch">Branch</label>
            <div>
              <input id="new-branch" v-model="branchModel" type="text" class="short" :disabled="!hasRepository" spellcheck="false" />
            </div>
          </div>

          <div v-if="itemType.usesScriptPath" class="field">
            <label for="new-script">Jenkinsfile path</label>
            <div>
              <input id="new-script" v-model="scriptPathModel" type="text" spellcheck="false" />
              <small class="field-help">Path of the pipeline script in the repository.</small>
            </div>
          </div>

          <div v-if="kind === 'multibranch'" class="field">
            <span></span>
            <label class="checkbox-label">
              <input v-model="periodicScanModel" type="checkbox" />
              Scan for new and deleted branches once a day
            </label>
          </div>
        </template>

        <h3>General</h3>
        <div class="field">
          <label for="new-name">Name</label>
          <div>
            <input id="new-name" v-model="nameModel" type="text" autocomplete="off" spellcheck="false"
                   :aria-invalid="!!nameMessage" @input="$emit('nameInput')" />
            <small v-if="nameMessage" class="field-error">{{ nameMessage }}</small>
            <small v-else-if="nameSuggested" class="field-help">Suggested from the repository name.</small>
          </div>
        </div>

        <div class="field">
          <label for="new-parent">Folder</label>
          <div>
            <SelectInput id="new-parent" v-model="parentModel" :disabled="parentLocked"
                         :options="folderOptions" />
            <small v-if="parentLocked" class="field-help">Created in this folder (opened from its menu).</small>
          </div>
        </div>

        <div class="field">
          <label for="new-description">Description<span class="optional"> (optional)</span></label>
          <div>
            <textarea id="new-description" v-model="descriptionModel" rows="2"></textarea>
          </div>
        </div>

        <div class="wizard-actions">
          <button type="button" class="btn" @click="$emit('goTo', 'type')">Back</button>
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
          <dd>{{ nameModel }}</dd>
          <dt>Folder</dt>
          <dd>{{ parentLabel }}</dd>
          <template v-if="hasRepository">
            <dt>Repository</dt>
            <dd>
              <code>{{ repositoryUrlModel }}</code>
              <span v-if="accessCheck?.status === 'checking'" class="muted"> – checking access...</span>
              <span v-else-if="accessCheck?.status === 'ok'" class="field-ok"> – accessible ✓</span>
            </dd>
            <dt>Credentials</dt>
            <dd>{{ credentialsIdModel || '— none —' }}</dd>
            <template v-if="itemType.usesBranch">
              <dt>Branch</dt>
              <dd>{{ branchModel }}</dd>
            </template>
          </template>
          <template v-if="itemType.usesScriptPath">
            <dt>Jenkinsfile</dt>
            <dd><code>{{ scriptPathModel || 'Jenkinsfile' }}</code></dd>
          </template>
          <template v-if="descriptionModel.trim()">
            <dt>Description</dt>
            <dd class="pre">{{ descriptionModel.trim() }}</dd>
          </template>
        </dl>

        <div v-if="accessCheck?.status === 'error'" class="message message-warning">
          <strong>Jenkins can't access the repository</strong> with these credentials.
          You can still create the project and fix the source later.
          <pre>{{ accessCheck.message }}</pre>
        </div>

        <label v-if="kind === 'multibranch'" class="checkbox-label scan-option">
          <input v-model="scanAfterCreateModel" type="checkbox" />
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
          <button type="button" class="btn" :disabled="isCreating" @click="$emit('goTo', 'details')">Back</button>
          <button type="button" class="btn btn-primary" :disabled="isCreating || !detailsValid" @click="$emit('create')">
            {{ isCreating ? 'Creating...' : 'Create' }}
          </button>
        </div>
      </div>
    </div>
  </dialog>
</template>

<script lang="ts" src="./NewItemDialog.ts"></script>

<style scoped src="./NewItemDialog.css"></style>
