<template>
  <section class="view branch-view">
    <div v-if="isLoading" class="view-loading"><Spinner /></div>
    <div v-else-if="loadError" class="view-loading text-error">Failed to load the job: {{ loadError }}</div>
    <template v-else-if="job">
      <BreadCrumbs :full-name="fullName" />
      <BranchToolbar :buildable="job.buildable" :job-url="job.url" :parameters="buildParameters"
                     :parameters-loaded="buildParametersLoaded" v-model:values="buildParameterValues"
                     :show-start-form="showStartForm" :is-starting="isStarting" :message="toolbarMessage"
                     :can-check-for-changes="canCheckForChanges" :is-checking-for-changes="isCheckingForChanges"
                     :is-refreshing="isPageLoading" @build="onBuildClick" @refresh="loadBuilds()"
                     @check-for-changes="checkForChanges" @start="startBuild" @cancel-start="cancelStart" />
      <div v-if="actionError || queueError" class="message message-error action-error">{{ actionError || queueError }}</div>
      <div class="build-page" :class="{ 'page-loading': isPageLoading }">
        <BranchDetails :builds="builds" :queued-builds="queuedBuilds" :cancelling-queued="cancellingQueued"
                       :pending-actions="pendingActions" @cancel-queued="cancelQueued"
                       @cancel="runBuildAction($event, 'cancel')" @force-stop="runBuildAction"
                       @delete="runBuildAction($event, 'delete')" :parameter-states="parameterStates"
                       @parameters-shown="showParameters" @parameters-hidden="hideParameters"
                       :console-states="consoleStates" @console-shown="showConsole"
                       @console-hidden="hideConsole" @load-flow-nodes="loadFlowNodes"
                       @update-input-values="updateInputValues" @submit-input="submitInput"
                       @abort-input="abortInput" />
        <Pagination v-if="totalBuilds > 0" v-model:page="page" v-model:page-size="pageSize" :total="totalBuilds" class="build-pagination" />
      </div>
    </template>
  </section>
</template>


<script lang="ts" src="./BranchView.ts"></script>

<style scoped src="./BranchView.css"></style>
