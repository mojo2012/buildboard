<script setup lang="ts">
import type { JenkinsItemType } from '#app/api/JenkinsApi.ts';
import Spinner from '#app/components/Spinner.vue';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { pageKind } from '#app/api/itemTypes.ts';
import { findItem } from '#app/composables/useItemTree.ts';
import { routeFullName } from '#app/routing/itemRoutes.ts';
import { errorMessage } from '#app/utils/errors.ts';
import BranchView from '#app/views/BranchView.vue';
import ProjectView from '#app/views/ProjectView.vue';
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

/**
 * Page for any Jenkins item, addressed by its path (/Deployment/airflow prod/release/dev-07).
 * Shows the build list for jobs and the project page for multibranch projects.
 */
const route = useRoute();
const jenkins = useJenkinsApi();

const fullName = computed(() => routeFullName(route));
const type = ref<JenkinsItemType | null>(null);
const itemUrl = ref<string | null>(null);
const error = ref<string | null>(null);

watch(fullName, async (name) => {
  error.value = null;
  const known = findItem(name);

  if (known) {
    type.value = known.type;
    itemUrl.value = known.url;
    return;
  }

  // Not in the navigation tree (e.g. discovered after startup): ask Jenkins
  type.value = null;
  try {
    const info = await jenkins.getItemInfo(name);
    if (name === fullName.value) {
      type.value = info.type;
      itemUrl.value = info.url;
    }
  } catch (err) {
    error.value = errorMessage(err);
  }
}, { immediate: true });

const kind = computed(() => (type.value ? pageKind(type.value) : null));
</script>

<template>
  <BranchView v-if="kind === 'job'" :key="`job-${fullName}`" :full-name="fullName" />
  <ProjectView v-else-if="kind === 'project'" :key="`project-${fullName}`" :full-name="fullName" />

  <section v-else class="view">
    <div v-if="error" class="view-loading text-error">Not found: {{ fullName }} ({{ error }})</div>
    <div v-else-if="!type" class="view-loading"><Spinner /></div>
    <div v-else class="view-loading item-message">
      <span>
        There is no page for this item here.
        <a v-if="itemUrl" :href="itemUrl" target="_blank" rel="noopener">Open in Jenkins</a>
      </span>
    </div>
  </section>
</template>

<style scoped>
.item-message {
  color: #666;
}

</style>
