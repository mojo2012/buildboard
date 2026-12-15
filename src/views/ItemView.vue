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


<script lang="ts" src="./ItemView.ts"></script>

<style scoped src="./ItemView.css"></style>
