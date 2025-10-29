<script setup lang="ts">
import { type JenkinsBuild, type JenkinsJob } from '#app/api/JenkinsApi.ts';
import BranchDetails from '#app/components/BranchDetails.vue';
import BreadCrumbs from '#app/components/BreadCrumbs.vue';
import Spinner from '#app/components/Spinner.vue';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { onMounted, ref, watch, type Ref } from 'vue';
import { useRoute } from 'vue-router';

const route = useRoute()
const jenkins = useJenkinsApi();

const isLoading = ref(true);
const branch: Ref<JenkinsJob | null> = ref(null);
const breadCrumbs: Ref<string[]> = ref([]);

onMounted(async () => {
  loadBranchDetails();
})

const loadBranchDetails = async() => {
  const name = route.params.branch as string

  branch.value = null;
  branch.value = await jenkins.getJenkinsWorkflowJob(name);
  isLoading.value = false;

  breadCrumbs.value = (branch.value.fullName?.split("/") ?? [])
      .map(name => decodeURIComponent(name));
}

const onCancelBuild = async(build: JenkinsBuild) => {
  const updatedJob = await jenkins.cancelBuild(build);

  Object.assign(build, updatedJob);
}

const onDeleteBuild = async(build: JenkinsBuild) => {
  const updatedJob = await jenkins.deleteBuild(build);

  build.id = null;
}

watch(() => route.params.branch, () => {
  loadBranchDetails();
})
</script>

<template>
  <section class="branch-view">
    <template v-if="isLoading">
      <Spinner class="center-content"></Spinner>
    </template>
    <template v-else>
      <template v-if="branch">
        <BreadCrumbs :items="breadCrumbs"></BreadCrumbs>
        <BranchDetails :branch="branch" @on-cancel-build="onCancelBuild" @on-delete-clicked="onDeleteBuild" />
      </template>
      <!-- <template v-if="!isLoading && !branch">
        <h1 class="center-content">Something went wrong ...</h1>
      </template> -->
    </template>
  </section>
</template>

<style scoped>
:root {
  .center-content {
    /* position: absolute; */
    /* top: 50%; */
    text-align: center;
  }
}
</style>
