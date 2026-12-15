<template>
  <div class="branch-details">
    <ul class="build-list" :class="{ 'with-job': showJob }">
      <li class="build-header">
        <div class="build-expand"></div>
        <div v-if="showJob" class="build-job">Project</div>
        <div class="build-number">#</div>
        <div class="build-result">Status</div>
        <div class="build-duration">Duration</div>
        <div class="build-user">User</div>
        <div class="build-start">Started</div>
        <div class="build-actions">Actions</div>
      </li>
      <li v-for="item in queuedBuilds" :key="'queue-' + item.id" class="build-row queued-row">
        <div class="build-expand"></div>
        <div v-if="showJob" class="build-job">
          <RouterLink :to="itemRoute(item.jobFullName)"><template v-for="(segment, i) in displaySegments(item.jobFullName)" :key="i"><template v-if="i > 0"> › </template><span class="job-segment">{{ segment }}</span></template></RouterLink>
        </div>
        <div class="build-number">—</div>
        <div class="build-result">
          <ResultBadge queued :title="item.why" />
        </div>
        <div class="build-duration" :title="item.why">
          <span class="build-duration-estimate">{{ formatDuration(Date.now() - item.inQueueSince) }}</span>
        </div>
        <div class="build-user">—</div>
        <div class="build-start">
          <span :title="'Scheduled ' + formatDateTime(item.inQueueSince)">{{ formatRelativeTime(item.inQueueSince) }}</span>
        </div>
        <div class="build-actions">
          <div class="action-buttons">
            <span v-if="cancellingQueued?.has(item.id)" class="action-btn action-pending" title="Cancelling…">
              <Spinner :size="14" aria-label="Cancelling" />
            </span>
            <button v-else class="action-btn cancel-btn" @click.prevent="cancelQueued(item)" title="Remove from queue">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">
                <path d="M4 4 L12 12 M12 4 L4 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </svg>
            </button>
          </div>
        </div>
      </li>
      <template v-for="build in builds" :key="build.url">
        <li v-if="build.id != null" class="build-row">
          <div class="build-expand">
            <button class="expand-btn" @click.prevent="toggleExpanded(build)">
              <svg v-if="isExpanded(build)" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="18 15 12 9 6 15"></polyline>
              </svg>
              <svg v-else xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="9 18 15 12 9 6"></polyline>
              </svg>
            </button>
          </div>
          <div v-if="showJob" class="build-job">
            <!-- Long paths wrap between the segments, never inside a name -->
            <RouterLink :to="itemRoute(jobOf(build))"><template v-for="(segment, i) in displaySegments(jobOf(build))" :key="i"><template v-if="i > 0"> › </template><span class="job-segment">{{ segment }}</span></template></RouterLink>
          </div>
          <div class="build-number">
            <a :href="build.url" target="_blank" rel="noopener">#{{ build.number }}</a>
          </div>
          <div class="build-result">
            <ResultBadge :result="build.result" :building="build.building" :waiting-for-input="isWaitingForInput(build)"
                         :cancelling="isStopping(build)" />
          </div>
          <div class="build-duration">
            <span v-if="!build.building">{{ formatDuration(build.duration) }}</span>
            <span v-else class="duration-with-bar">
              <span class="build-duration-estimate">~ {{ formatDuration(build.duration > 0 ? build.duration : (build.estimatedDuration || 0)) }}</span>
            </span>
          </div>
          <div class="build-user" :title="startedBy(build) || undefined">
            <span>{{ startedBy(build) || '—' }}</span>
          </div>
          <div class="build-start">
            <span :title=" formatDateTime(build.timestamp)">{{ formatRelativeTime(build.timestamp) }}</span>
          </div>
          <div class="build-actions">
            <div class="action-buttons">
              <template v-if="pendingActions.has(build.url)">
                <span class="action-btn action-pending" :title="isStopping(build) ? 'Cancelling…' : 'Deleting…'">
                  <Spinner :size="14" :aria-label="isStopping(build) ? 'Cancelling' : 'Deleting'" />
                </span>
                <button v-if="pendingActions.get(build.url)?.escalation === 'terminate'" type="button" class="force-btn"
                        title="The build is still running: abort its running steps right away (post steps may be skipped)"
                        @click="forceStop(build, 'terminate')">
                  Force stop
                </button>
                <button v-else-if="pendingActions.get(build.url)?.escalation === 'kill'" type="button" class="force-btn"
                        title="The build is still running: end it immediately, without any cleanup"
                        @click="confirmKill(build)">
                  Kill
                </button>
              </template>
              <button v-else-if="build.building" class="action-btn cancel-btn" @click.prevent="cancel(build)" title="Cancel build">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">
                  <path d="M4 4 L12 12 M12 4 L4 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                </svg>
              </button>
              <button v-else class="action-btn cancel-btn" @click.prevent="deleteBuild(build)" title="Delete build">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">
                  <path d="M2 4h12M6 4V2h4v2m-5 0v10a1 1 0 001 1h4a1 1 0 001-1V4H5z" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
            </div>
          </div>
        </li>
        <li v-if="isExpanded(build)" class="build-log-row">
          <Tabs :tabs="buildTabs" v-model="activeTabs[build.url]">
            <template #details>
              <BuildInfo :build="build" />
            </template>
            <template #console>
              <BuildConsoleOutput :console-url="consoleState(build)?.consoleUrl ?? build.url + 'console'"
                               :console-text-url="consoleState(build)?.consoleTextUrl ?? ''"
                               :build-timestamp="build.timestamp"
                               :raw-output="consoleState(build)?.rawOutput ?? ''"
                               :is-loading="consoleState(build)?.isLoading ?? true"
                               :is-streaming="consoleState(build)?.isStreaming ?? false"
                               :error="consoleState(build)?.error ?? null"
                               :parser="consoleState(build)?.parser"
                               :version="consoleState(build)?.version ?? 0"
                               :flow-node-logs="consoleState(build)?.flowNodeLogs"
                               :flow-node-version="consoleState(build)?.flowNodeVersion ?? 0"
                               :stage-timings="consoleState(build)?.stageTimings ?? []"
                               :now="consoleState(build)?.now ?? 0"
                               @shown="consoleShown(build)"
                               @hidden="consoleHidden(build)"
                               @load-flow-nodes="(windowed, full, minLines) => loadFlowNodes(build, windowed, full, minLines)" />
            </template>
            <template #parameters>
              <BuildParameters :jenkins-input-url="build.url + 'input/'"
                               :error="parameterState(build)?.error ?? null"
                               :is-loaded="parameterState(build)?.isLoaded ?? false"
                               :pending-inputs="parameterState(build)?.pendingInputs ?? []"
                               :input-values="parameterState(build)?.inputValues ?? {}"
                               :busy-input-id="parameterState(build)?.busyInputId ?? null"
                               :show-input-fallback="parameterState(build)?.showInputFallback ?? false"
                               :build-parameters="parameterState(build)?.buildParameters ?? []"
                               :used-input-steps="parameterState(build)?.usedInputSteps ?? false"
                               :description="parameterState(build)?.description ?? null"
                               @shown="parametersShown(build)"
                               @hidden="parametersHidden(build)"
                               @update-input-values="(inputId, values) => updateInputValues(build, inputId, values)"
                               @submit-input="submitInput(build, $event)"
                               @abort-input="abortInput(build, $event)" />
            </template>
          </Tabs>
        </li>
      </template>
    </ul>
  </div>
</template>

<script lang="ts" src="./BranchDetails.ts"></script>

<style scoped src="./BranchDetails.css"></style>
