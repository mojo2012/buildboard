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
                           :project-url="item.url" :git-repositories="gitRepositories" :scan-log-url="item.url + 'indexing/console'"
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


<script lang="ts" src="./ProjectView.ts"></script>

<style scoped src="./ProjectView.css"></style>
