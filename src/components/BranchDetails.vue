<template>
  <div class="branch-details">
    <ul class="build-list">
      <li class="build-header">
        <div class="build-expand"></div>
        <div class="build-number">#</div>
        <div class="build-result">Status</div>
        <div class="build-duration">Duration</div>
        <div class="build-user">User</div>
        <div class="build-start">Started</div>
        <div class="build-actions">Actions</div>
      </li>
      <template v-for="build in builds" :key="build.id || -1">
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
          <div class="build-number">
            <a :href="build.url" target="_blank" rel="noopener">#{{ build.number }}</a>
          </div>
          <div class="build-result">
            <span :class="['result-badge', resultClass(build.result, build.building)]">
              {{ resultLabel(build.result, build.building) }}
            </span>
          </div>
          <div class="build-duration">
            <span v-if="!build.building">{{ formatDuration(build.duration) }}</span>
            <span v-else class="duration-with-bar">
              <span class="build-duration-estimate">~ {{ formatDuration(build.duration > 0 ? build.duration : (build.estimatedDuration || 0)) }}</span>
            </span>
          </div>
          <div class="build-user">
            <span>{{ build.actions?.find(a => a.causes)?.causes?.[0]?.userName || '—' }}</span>
          </div>
          <div class="build-start">
            <span :title=" formatDateTime(build.timestamp)">{{ formatRelativeTime(build.timestamp) }}</span>
          </div>
          <div class="build-actions">
            <div class="action-buttons">
              <button v-if="build.building" class="action-btn cancel-btn" @click.prevent="onCancelClicked(build)" title="Cancel build">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">
                  <path d="M4 4 L12 12 M12 4 L4 12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
                </svg>
              </button>
              <button v-if="!build.building" class="action-btn cancel-btn" @click.prevent="onDeleteClicked(build)" title="Delete build">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">
                  <path d="M2 4h12M6 4V2h4v2m-5 0v10a1 1 0 001 1h4a1 1 0 001-1V4H5z" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
            </div>
          </div>
        </li>
        <li v-if="isExpanded(build)" class="build-log-row">
          <pre class="build-log-placeholder">Loading console log...</pre>
        </li>
      </template>
    </ul>
  </div>
</template>

<script setup lang="ts">
import type { JenkinsBuild, JenkinsJob } from '#app/api/JenkinsApi.ts';
import { ref, type Ref } from 'vue';

interface Props {
  branch: JenkinsJob
}

const props = defineProps<Props>()

const emits = defineEmits<{
  // onCancelBuild: JenkinsJob;
  (e: 'onCancelBuild', build: JenkinsBuild): void,
  (e: 'onDeleteClicked', build: JenkinsBuild): void,
}>();

const builds: Ref<Array<JenkinsBuild>> = ref([]);

builds.value = props.branch.builds;

const toggleExpanded = (build: JenkinsBuild) => {
  build.expanded = !build.expanded;
}

const isExpanded = (build: JenkinsBuild): boolean => {
  return build.expanded ?? false;
}

/**
 * Format duration in ms to h:mm:ss h, mm:ss min or 0:ss min
 */
function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours >= 1) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')} h`;
  }

  if (minutes < 1) {
    return `0:${String(seconds).padStart(2, '0')} min`;
  }

  return `${minutes}:${String(seconds).padStart(2, '0')} min`;
}

/**
 * Format relative time (e.g., "vor 2 h", "vor 3 min")
 */
function formatRelativeTime(timestamp: number): string {
  const now = Date.now()
  const diff = now - timestamp
  const seconds = Math.floor(diff / 1000)
  if (seconds < 60) return `${seconds} s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.floor(hours / 24)

  return `${days} d ago`
}

/**
 * Progress percent for running build
 */
function progressPercent(build: JenkinsBuild): number {
  if (!build.building || !build.estimatedDuration) return 0
  // Clamp between 5% and 99% for running builds
  const percent = Math.min(99, Math.max(5, Math.round((build.duration / build.estimatedDuration) * 100)))
  return percent
}

/**
 * Build result class for color indicator
 */
function resultClass(result?: JenkinsBuild['result'], building?: boolean): string {
  if (building) return 'result-building'
  switch (result) {
    case 'SUCCESS': return 'result-success'
    case 'FAILURE': return 'result-failure'
    case 'UNSTABLE': return 'result-unstable'
    case 'ABORTED': return 'result-aborted'
    case 'NOT_BUILT': return 'result-notbuilt'
    default: return 'result-unknown'
  }
}

/**
 * Build result label
 */
function resultLabel(result?: JenkinsBuild['result'], building?: boolean): string {
  if (building) return 'IN PROGRESS'
  return result ?? 'UNKNOWN'
}

/**
 * Format timestamp to human-readable date and time (e.g. 2025-10-27 08:45)
 */
function formatDateTime(timestamp: number): string {
  const date = new Date(timestamp)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  const hh = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')

  return `${yyyy}-${mm}-${dd} ${hh}:${min}`
}

const onCancelClicked = (build: JenkinsBuild) => {
  emits("onCancelBuild", build);
}

const onDeleteClicked = (build: JenkinsBuild) => {
  emits("onDeleteClicked", build);
}
</script>

<style scoped>
.branch-details {
  margin: 0;
  padding: 0.5rem;
}

.build-list {
  list-style: none;
  margin: 0;
  padding: 0;

  /* display: grid;
  grid-template-columns: 4em 9em 7em 10em 1fr; */
}


.build-header {
  font-weight: 600;
  color: #333;
  display: grid;
  grid-template-columns: 2.5em 4em 9em 7em 10em 0.5fr 1.5fr;
  align-items: center;
  column-gap: 1rem;
}

.build-row {
  font-size: 1rem;
}

.build-row,
.build-header {
  display: grid;
  padding: 0.5rem 0;
  border-bottom: 1px solid #ccc;
  grid-template-columns: 2.5em 4em 9em 7em 10em 0.5fr 1.5fr;
  align-items: center;
  column-gap: 1rem;
}

.build-expand {
  text-align: center;
}

.expand-btn {
  background: none;
  border: none;
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #666;
  transition: color 0.2s;
  width: 1.5em;
  height: 1.5em;
}

.expand-btn:hover {
  color: #1976d2;
}

.build-number {
  text-align: left;
  font-family: monospace;
  font-weight: bold;
}

.build-number a {
  color: #1976d2;
  text-decoration: none;
}

.build-number a:hover {
  text-decoration: underline;
}

.build-result {
  text-align: left;
}

.result-badge {
  display: inline-flex;
  justify-content: center;
  align-items: center;
  padding: 0.1em 0.9em;
  border-radius: 1em;
  font-size: 0.95em;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-align: center;
  min-width: 7em;
}

.result-success {
  background: #e6f4ea;
  color: #1b5e20;
  border: 1px solid #b7dfc8;
}

.result-failure {
  background: #fde5e5;
  color: #c62828;
  border: 1px solid #f6bcbc;
}

.result-unstable {
  background: #fff8e1;
  color: #bfa300;
  border: 1px solid #ffe082;
}

.result-aborted {
  background: #f3e5f5;
  color: #6a1b9a;
  border: 1px solid #ce93d8;
}

.result-notbuilt,
.result-unknown {
  background: #ececec;
  color: #757575;
  border: 1px solid #cccccc;
}


/* Animated gradient effect for building result badge */
.result-building {
  background: linear-gradient(90deg, #e3f2fd 25%, #bbdefb 50%, #e3f2fd 75%);
  background-size: 80px 100%;
  color: #1976d2;
  border: 1px solid #90caf9;
  animation: progress-loop 1s linear infinite;
  transition: none;
}

.build-duration {
  text-align: left;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-variant-numeric: tabular-nums;
}

.build-duration-estimate {}

.build-user {
  text-align: left;
  color: #444;
  font-size: 0.95em;
}

.build-start {
  text-align: right;
  color: #555;
  font-size: 0.96em;
}

.build-actions {
  text-align: left;
}

@keyframes progress-loop {
  0% {
    background-position: 0 0;
  }

  100% {
    background-position: 80px 0;
  }
}

.action-buttons {
  display: flex;
  gap: 0.5rem;
  align-items: center;
}

.action-btn {
  background: none;
  border: none;
  cursor: pointer;
  padding: 0.25rem;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #666;
  transition: color 0.2s;
}

.action-btn:hover {
  color: #c62828;
}

.cancel-btn svg {
  pointer-events: none;
}

.build-log-row {
  background-color: #f9f9f9;
  padding-left: 3.5rem;
  border-bottom: 1px solid #ddd;
}

.build-log-placeholder {
  margin: 0;
  font-family: monospace, monospace;
  font-size: 0.9rem;
  color: #666;
  white-space: pre-wrap;
  padding: 0.5rem 0;
}
</style>
