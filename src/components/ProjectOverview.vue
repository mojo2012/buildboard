<template>
  <div class="project-overview">
    <Toolbar :actions="actions" class="overview-toolbar" />
    <div v-if="message" class="toolbar-message" :class="'text-' + message.type">{{ message.text }}</div>

    <div v-if="isLoading" class="view-loading"><Spinner /></div>
    <div v-else-if="error" class="overview-error">Failed to load branches: {{ error }}</div>
    <p v-else-if="!branches.length" class="overview-empty">No branches found. Run a scan to discover branches.</p>

    <ul v-else class="branch-list">
      <li class="branch-header">
        <div>Branch</div>
        <div>Status</div>
        <div class="build-number">Last build</div>
        <div class="duration">Duration</div>
        <div class="col-right">Started</div>
        <div>Actions</div>
      </li>
      <!-- The last branch indexing (scan of the repository), always on top -->
      <li v-if="showScanRow && scan" class="branch-row scan-row" title="Branch indexing: open its log in Jenkins" @click="$emit('openScanLog')">
        <div class="branch-name">
          <svg class="scan-icon" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" :class="{ spinning: scan.running }">
            <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <span>Branch indexing</span>
        </div>
        <div class="branch-status">
          <ResultBadge :building="scan.running" :result="scanResult" :label="scan.running ? 'SCANNING' : undefined" />
        </div>
        <div class="scan-log">
          <a :href="scanLogUrl" target="_blank" rel="noopener" @click.stop>Log</a>
        </div>
        <div class="duration">{{ scan.running ? '' : scan.duration }}</div>
        <div class="col-right started">
          <span v-if="scan.startedAt" :title="formatDateTime(scan.startedAt)">{{ formatRelativeTime(scan.startedAt) }}</span>
        </div>
        <div class="actions">
          <button type="button" class="action-btn" :disabled="scan.running" title="Scan now" @click.stop="$emit('scan')">
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v2.6h-2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </div>
      </li>
      <li v-for="branch in branches" :key="branch.name" class="branch-row" :class="{ disabled: !branch.buildable }"
          @click="$emit('openBranch', branch)">
        <div class="branch-name">
          <BranchStatusIcon :name="branch.name" :color="branch.color" />
          <span :title="branch.displayName">{{ branch.displayName }}</span>
        </div>
        <div class="branch-status">
          <ResultBadge v-if="!branch.buildable" label="DISABLED" />
          <ResultBadge v-else-if="!branch.lastBuild" label="NO BUILDS" />
          <ResultBadge v-else :result="branch.lastBuild.result" :building="branch.lastBuild.building"
                       :waiting-for-input="isWaitingForInput(branch.lastBuild)" />
        </div>
        <div class="build-number">
          <a v-if="branch.lastBuild" :href="branch.lastBuild.url" target="_blank" rel="noopener" @click.stop>#{{ branch.lastBuild.number }}</a>
        </div>
        <div class="duration">
          <span v-if="branch.lastBuild">{{ branch.lastBuild.building ? '~ ' : '' }}{{ buildDuration(branch.lastBuild) }}</span>
        </div>
        <div class="col-right started">
          <span v-if="branch.lastBuild" :title="formatDateTime(branch.lastBuild.timestamp) + ' · ' + (startedBy(branch.lastBuild) || '—')">
            {{ formatRelativeTime(branch.lastBuild.timestamp) }}
          </span>
        </div>
        <div class="actions">
          <button type="button" class="action-btn" :disabled="!branch.buildable || startingBranch === branch.name"
                  :title="branch.hasParameters ? 'Build with parameters (opens the branch)' : 'Build now'"
                  @click.stop="$emit('buildBranch', branch)">
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4.5 2.5v11l9-5.5z" fill="currentColor" /></svg>
            <span v-if="branch.hasParameters" class="params-hint">…</span>
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script lang="ts" src="./ProjectOverview.ts"></script>

<style scoped src="./ProjectOverview.css"></style>
