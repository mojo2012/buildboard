<script setup lang="ts">
import type { JenkinsBranchSummary, JenkinsItemBase } from '#app/api/JenkinsApi.ts';
import BreadCrumbs from '#app/components/BreadCrumbs.vue';
import ConfigForm from '#app/components/config/ConfigForm.vue';
import XmlEditor from '#app/components/config/XmlEditor.vue';
import ProjectOverview from '#app/components/ProjectOverview.vue';
import Spinner from '#app/components/Spinner.vue';
import Tabs, { type TabDefinition } from '#app/components/Tabs.vue';
import ToolbarButton from '#app/components/toolbar/ToolbarButton.vue';
import { useRepositorySuggestions } from '#app/composables/useRepositorySuggestions.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { useProjectOverview } from '#app/composables/useProjectOverview.ts';
import { getConfigSchema } from '#app/config/index.ts';
import { parseConfigXml, serializeConfigXml } from '#app/config/xml.ts';
import { itemRoute } from '#app/routing/itemRoutes.ts';
import { errorMessage } from '#app/utils/errors.ts';
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router';

/** Page of a project (multibranch): overview and configuration */
const props = defineProps<{
  fullName: string;
}>();

const jenkins = useJenkinsApi();
const router = useRouter();

const item = ref<JenkinsItemBase | null>(null);

/** Branches and scan of a multibranch project, shown by the generic ProjectOverview */
const {
  branches: overviewBranches,
  scan: overviewScan,
  isLoading: isOverviewLoading,
  isRefreshing: isOverviewRefreshing,
  error: overviewError,
  message: overviewMessage,
  startingBranch: overviewStartingBranch,
  refresh: refreshOverview,
  startScan: startOverviewScan,
  startBranchBuild,
} = useProjectOverview(item);

/** Builds without parameters start right away; otherwise the branch page with its start form opens */
function buildBranch(branch: JenkinsBranchSummary) {
  if (branch.hasParameters) {
    router.push(itemRoute(branch.fullName, { start: '1' }));
    return;
  }
  void startBranchBuild(branch);
}

function openBranch(branch: JenkinsBranchSummary) {
  router.push(itemRoute(branch.fullName));
}

function openScanLog() {
  if (item.value) window.open(item.value.url + 'indexing/console', '_blank', 'noopener');
}

/** Config exactly as last returned by Jenkins, used to detect concurrent changes */
const serverXml = ref('');
/** serverXml normalized by the browser's serializer, used to detect local changes */
const originalXml = ref('');
/** Config as currently edited (shared by the form and the XML tab) */
const xml = ref('');

const isLoading = ref(true);
const isSaving = ref(false);
const loadError = ref<string | null>(null);
const saveError = ref<string | null>(null);
const hasConflict = ref(false);
const savedMessage = ref(false);

const schema = computed(() => (item.value ? getConfigSchema(item.value.type) : undefined));

/** Repository/server suggestions, shared and cached (see useRepositorySuggestions) */
const { suggestions: repositorySuggestions, servers: serverSuggestions } = useRepositorySuggestions();
const credentialSuggestions = ref<{ value: string; label: string }[]>([]);
async function loadCredentialSuggestions() {
  try {
    const credentials = await jenkins.getCredentials();
    credentialSuggestions.value = credentials.map((c) => ({ value: c.id, label: c.displayName }));
  } catch { /* suggestions are best effort */ }
}

const isDirty = computed(() => xml.value !== originalXml.value);

const mainTab = ref('');
const mainTabs = computed<TabDefinition[]>(() => [
  ...(item.value?.type === 'multibranch' ? [{ id: 'overview', label: 'Overview' }] : []),
  // Marks unsaved changes, so they aren't forgotten while looking at the overview
  ...(schema.value ? [{ id: 'configuration', label: isDirty.value ? 'Configuration •' : 'Configuration' }] : []),
  { id: 'xml', label: isDirty.value ? 'Configuration (XML) •' : 'Configuration (XML)' },
]);

const isXmlValid = computed(() => {
  try {
    parseConfigXml(xml.value);
    return true;
  } catch {
    return false;
  }
});


async function load() {
  isLoading.value = true;
  loadError.value = null;
  saveError.value = null;
  hasConflict.value = false;
  savedMessage.value = false;

  try {
    mainTab.value = '';
    const [info, config] = await Promise.all([jenkins.getItemInfo(props.fullName), jenkins.getItemConfig(props.fullName)]);
    item.value = info;
    applyServerXml(config);
  } catch (err) {
    loadError.value = errorMessage(err);
  } finally {
    isLoading.value = false;
  }
}

/**
 * The browser serializes some constructs differently (e.g. <a></a> as <a/>), which is
 * semantically identical. Normalizing up front makes "changed" mean actually changed.
 */
function applyServerXml(raw: string) {
  serverXml.value = raw;
  try {
    originalXml.value = serializeConfigXml(parseConfigXml(raw));
  } catch {
    originalXml.value = raw;
  }
  xml.value = originalXml.value;
}

async function save() {
  if (!item.value || !isDirty.value || !isXmlValid.value) return;

  isSaving.value = true;
  saveError.value = null;
  savedMessage.value = false;

  try {
    // Don't overwrite changes someone else made in the meantime
    const current = await jenkins.getItemConfig(props.fullName);
    if (current !== serverXml.value) {
      hasConflict.value = true;
      return;
    }

    await jenkins.updateItemConfig(props.fullName, xml.value);

    // Reload what Jenkins actually stored (it may normalize the XML)
    applyServerXml(await jenkins.getItemConfig(props.fullName));
    savedMessage.value = true;
  } catch (err) {
    saveError.value = errorMessage(err);
  } finally {
    isSaving.value = false;
  }
}

function discard() {
  xml.value = originalXml.value;
  saveError.value = null;
}

function confirmLeave(): boolean {
  return !isDirty.value || window.confirm('You have unsaved changes. Discard them?');
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (isDirty.value) event.preventDefault();
}

onBeforeRouteLeave(() => confirmLeave());
onBeforeRouteUpdate(() => confirmLeave());

onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload);
  load();
  void loadCredentialSuggestions();
});

onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload));

watch(xml, () => {
  savedMessage.value = false;
});
</script>

<template>
  <section class="view project-view">
    <BreadCrumbs :full-name="fullName" />

    <div v-if="isLoading" class="view-loading"><Spinner /></div>

    <div v-else-if="loadError" class="message message-error">
      Failed to load the project configuration: {{ loadError }}
    </div>

    <div v-else-if="item" class="project-content">
      <header class="project-header">
        <h2>{{ item.displayName }}</h2>
        <p v-if="item.description" class="project-description">{{ item.description }}</p>
      </header>

      <Tabs :key="item.fullName" v-model="mainTab" :tabs="mainTabs" class="main-tabs">
        <template #overview>
          <ProjectOverview v-if="item.type === 'multibranch'"
                           :project-url="item.url" :scan-log-url="item.url + 'indexing/console'"
                           :branches="overviewBranches" :scan="overviewScan"
                           :is-loading="isOverviewLoading" :is-refreshing="isOverviewRefreshing"
                           :error="overviewError" :message="overviewMessage"
                           :starting-branch="overviewStartingBranch"
                           @scan="startOverviewScan" @refresh="refreshOverview"
                           @open-scan-log="openScanLog" @open-branch="openBranch"
                           @build-branch="buildBranch" />
        </template>

        <template #configuration>
          <div class="config-actions">
            <ToolbarButton :action="{ id: 'configure', label: 'Configure in Jenkins', href: item.url + 'configure' }" />
            <button type="button" class="btn" :disabled="!isDirty || isSaving" @click="discard">Discard changes</button>
            <button type="button" class="btn btn-primary" :disabled="!isDirty || !isXmlValid || isSaving" @click="save">
              {{ isSaving ? 'Saving...' : 'Save' }}
            </button>
          </div>

          <div v-if="hasConflict" class="message message-error">
            The configuration was changed in Jenkins in the meantime, so your changes were not saved.
            <button type="button" class="btn" @click="load">Reload (discards your changes)</button>
          </div>
          <div v-else-if="saveError" class="message message-error">Saving failed: {{ saveError }}</div>
          <div v-else-if="savedMessage" class="message message-success">Configuration saved.</div>

          <ConfigForm v-if="schema" v-model="xml" :schema="schema" :suggestions="{ repositories: repositorySuggestions, credentials: credentialSuggestions, servers: serverSuggestions }" />
        </template>

        <template #xml>
          <div class="config-actions">
            <ToolbarButton :action="{ id: 'configure', label: 'Configure in Jenkins', href: item.url + 'configure' }" />
            <button type="button" class="btn" :disabled="!isDirty || isSaving" @click="discard">Discard changes</button>
            <button type="button" class="btn btn-primary" :disabled="!isDirty || !isXmlValid || isSaving" @click="save">
              {{ isSaving ? 'Saving...' : 'Save' }}
            </button>
          </div>

          <div v-if="hasConflict" class="message message-error">
            The configuration was changed in Jenkins in the meantime, so your changes were not saved.
            <button type="button" class="btn" @click="load">Reload (discards your changes)</button>
          </div>
          <div v-else-if="saveError" class="message message-error">Saving failed: {{ saveError }}</div>
          <div v-else-if="savedMessage" class="message message-success">Configuration saved.</div>

          <XmlEditor v-model="xml" />
        </template>
      </Tabs>
    </div>
  </section>
</template>

<style scoped>
.project-content {
  padding: 0.5rem 0.5rem 2rem;
  text-align: left;
}

.project-header {
  margin-bottom: 0.5rem;
}

.project-header h2 {
  margin: 0.25rem 0;
}

.project-description {
  margin: 0;
  color: #666;
}

.config-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.75rem;
  margin-bottom: 0.5rem;
}

/* Messages of this page are centered (look: see style.css) */
.message {
  text-align: center;
}

.message .btn {
  margin-left: 0.75rem;
}

</style>
