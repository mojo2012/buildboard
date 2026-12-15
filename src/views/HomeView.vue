<template>
  <section class="view home-view">
    <div v-if="isLoading" class="view-loading"><Spinner /></div>
    <div v-else-if="loadError && builds.length === 0" class="view-loading text-error">Failed to load the builds: {{ loadError }}</div>
    <div v-else class="home-content">
      <h2>Recent builds</h2>
      <p class="muted subtitle">Newest builds of all projects and folders</p>

      <div v-if="actionError" class="message message-error">{{ actionError }}</div>
      <div v-if="loadError" class="message message-error">Failed to refresh: {{ loadError }}</div>

      <p v-if="builds.length === 0" class="muted">No builds yet.</p>
      <template v-else>
        <BranchDetails :builds="builds" :pending-actions="pendingActions" show-job
                       @cancel="runBuildAction($event, 'cancel')" @force-stop="runBuildAction"
                       @delete="runBuildAction($event, 'delete')" :parameter-states="parameterStates"
                       @parameters-shown="showParameters" @parameters-hidden="hideParameters"
                       :console-states="consoleStates" @console-shown="showConsole"
                       @console-hidden="hideConsole" @load-flow-nodes="loadFlowNodes"
                       @update-input-values="updateInputValues" @submit-input="submitInput"
                       @abort-input="abortInput" />

        <div v-if="builds.length >= limit && limit < MAX_BUILDS" class="show-more">
          <button type="button" class="btn" :disabled="isLoadingMore" @click="showMore">
            {{ isLoadingMore ? 'Loading…' : 'Show more' }}
          </button>
        </div>
      </template>
    </div>
  </section>
</template>


<script lang="ts" src="./HomeView.ts"></script>

<style scoped src="./HomeView.css"></style>
