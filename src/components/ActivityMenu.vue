<template>
  <div ref="menu" class="activity-menu">
    <button type="button" class="header-button activity-button" :class="{ active: running.length > 0, open: isOpen }" @click="toggle"
            :title="activeCount ? `${running.length} running, ${queued.length} queued` : 'Nothing running'"
            aria-haspopup="true" :aria-expanded="isOpen" aria-label="Current activity">
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
        <path d="M2 10h3.5l2-5.5 4 11 2-5.5H18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <span v-if="activeCount > 0" class="badge">{{ activeCount }}</span>
    </button>

    <div v-if="isOpen" class="header-dropdown dropdown" role="menu">
      <div v-if="error" class="dropdown-error">Failed to load activity: {{ error }}</div>
      <div v-else-if="!isLoaded" class="dropdown-empty">Loading...</div>
      <div v-else-if="activeCount === 0" class="dropdown-empty">Nothing running or queued.</div>

      <template v-else>
        <section v-if="running.length">
          <h4>Running <span class="count">{{ running.length }}</span></h4>
          <ul>
            <li v-for="item in running" :key="item.url" class="activity-item" role="menuitem" tabindex="0"
                @click="open(item, item.kind)" @keydown.enter="open(item, item.kind)">
              <div class="item-main">
                <span class="kind" :class="'kind-' + item.kind">{{ item.kind === 'scan' ? 'Scan' : 'Build' }}</span>
                <span class="item-name" :title="item.displayName">{{ item.displayName }}</span>
                <a class="console-link" :href="consoleUrl(item)" target="_blank" rel="noopener" title="Console in Jenkins" @click.stop>
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 4l3 3-3 3M8 11h5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
                </a>
              </div>
              <div class="item-meta">
                <span>{{ elapsed(item.timestamp) }}</span>
                <span v-if="item.estimatedDuration && item.estimatedDuration > 0" class="muted">
                  of ~{{ formatDuration(item.estimatedDuration) }}
                </span>
              </div>
              <div v-if="progressOf(item) !== null" class="progress"><div class="progress-bar" :style="{ width: progressOf(item) + '%' }"></div></div>
              <div v-else class="progress indeterminate"><div class="progress-bar"></div></div>
            </li>
          </ul>
        </section>

        <section v-if="queued.length">
          <h4>Queued <span class="count">{{ queued.length }}</span></h4>
          <ul>
            <li v-for="item in queued" :key="item.id" class="activity-item" role="menuitem" tabindex="0"
                @click="open(item, 'build')" @keydown.enter="open(item, 'build')">
              <div class="item-main">
                <span class="kind kind-queued">{{ item.stuck ? 'Stuck' : 'Queued' }}</span>
                <span class="item-name" :title="item.displayName">{{ item.displayName }}</span>
              </div>
              <div class="item-meta">
                <span>waiting {{ elapsed(item.inQueueSince) }}</span>
                <span v-if="item.why" class="muted why" :title="item.why">· {{ item.why }}</span>
              </div>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </div>
</template>

<script lang="ts" src="./ActivityMenu.ts"></script>

<style scoped src="./ActivityMenu.css"></style>
