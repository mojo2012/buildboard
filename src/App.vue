<script setup lang="ts">
import { JenkinsApi, type JenkinsFolder, type JenkinsItemBase } from '#app/api/jenkins.api.ts';
import Navigation from '#app/components/Navigation.vue';
import { ref, type Ref } from 'vue';

const items: Ref<JenkinsItemBase[]> = ref([]);

const loadJenkinsBuildConfigs = async (): Promise<void> => {
  const baseUrl = import.meta.env.VITE_JENKINS_SERVER;

  const jenkins = new JenkinsApi({
    username: import.meta.env.VITE_JENKINS_USER,
    apiToken: import.meta.env.VITE_JENKINS_API_TOKEN,
    baseUrl: baseUrl,
  });

  const rootItem: JenkinsFolder = {
    type: 'folder',
    fullName: "Jenkins",
    fullDisplayName: "Jenkins",
    _class: "",
    displayName: "Jenkins",
    name: "Jenkins",
    description: "Jenkins",
    url: baseUrl,
    jobs: []
  };

  // Get all items with hierarchical structure
  try {
    const allItems = await jenkins.getAllItems({typeFilter: ['folder', 'freestyle-project', 'matrix-project', 'multibranch', 'organization-folder', 'pipeline']});
    rootItem.jobs.push(... allItems);
  } catch (ex) {
    console.error(ex);
  }

  console.debug("Jenkins data", rootItem.jobs);

  items.value.push(rootItem);
}

loadJenkinsBuildConfigs();

</script>

<template>
  <header>
    <span>Jenkins Vue</span>
  </header>
  <aside>
    <Navigation
        :items="items"
        display-property="displayName"
        children-property="jobs" />
  </aside>
  <main>
  </main>
</template>

<style scoped>
header {
  background-color: var(--primary-color);
  padding: 5px;
  width: 100%;
  height: 2rem;

  h1 {

  }
}

aside {
  background-color: var(--primary-background-color-light);
  width: 300px;
  padding: 10px;
  float: left;
  height: 100vh;
  border-right: 1px solid var(--color-grey-dark);
}

main {
  margin-left: 200px;
}
</style>
