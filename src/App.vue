<script setup lang="ts">
import { type JenkinsItem } from '#app/api/JenkinsApi.ts';
import Navigation from '#app/components/Navigation.vue';
import Spinner from '#app/components/Spinner.vue';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { ref, type Ref } from 'vue';
import { RouterView } from 'vue-router';

const items: Ref<JenkinsItem[]> = ref([]);
const baseUrl = import.meta.env.VITE_JENKINS_SERVER;
const jenkins = useJenkinsApi(baseUrl);

const loadJenkinsBuildConfigs = async (): Promise<void> => {

  // Get all items with hierarchical structure
  try {
    const allItems = await jenkins.getAllItems({typeFilter: ['folder', 'freestyle-project', 'matrix-project', 'multibranch', 'organization-folder', 'pipeline']});
    items.value.push(... allItems);
  } catch (ex) {
    console.error(ex);
  }
}

loadJenkinsBuildConfigs();

</script>

<template>
  <header>
    <span>Jenkins Vue</span>
  </header>

  <template v-if="items.length > 0">
    <div class="layout">
      <aside>
        <Navigation
            :items="items"
            display-property="displayName"
            children-property="jobs" />
      </aside>
      <main>
        <RouterView />
      </main>
    </div>
  </template>
  <template v-else>
    <Spinner></Spinner>
  </template>
</template>

<style scoped>
header {
  background-color: var(--primary-color);
  padding: 5px;
  top: 0;
  position: absolute;
  width: 100%;
  height: var(--header-height);
  max-height: var(--header-height);
  box-sizing: border-box;

  h1 {

  }
}

.layout {
  display: flex;
  height: calc(100vh - var(--header-height));
  margin-top: var(--header-height);
}

aside {
  flex: 0 0 var(--navigation-width);
  background-color: var(--primary-background-color-light);
  padding: 10px;
  border-right: 1px solid var(--color-grey-dark);
  overflow-y: auto;
}

main {
  flex: 1;
  overflow-y: auto;
  background: var(--background-color, #fff);
}
</style>
