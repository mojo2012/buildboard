<template>
  <div class="console-output">
    <div class="console-toolbar">
      <span v-if="isStreaming" class="console-status streaming">● live</span>
      <template v-if="hasBlocks && !showRaw">
        <button type="button" class="console-action" @click="expandAll">Expand all</button>
        <button type="button" class="console-action" @click="collapseAll">Collapse all</button>
      </template>
      <label class="console-action">
        <input v-model="showRaw" type="checkbox" />
        Raw
      </label>
      <a :href="consoleUrl" target="_blank" rel="noopener">Open in Jenkins</a>
    </div>
    <div v-if="error" class="console-error">Failed to load console output: {{ error }}</div>
    <div v-else class="console-frame" @keydown="onLogKeydown">
      <div v-if="searchOpen" class="log-search">
        <input ref="searchInput" v-model="searchQuery" type="search" placeholder="Search in log"
               aria-label="Search in log" @keydown="onSearchKeydown" />
        <span class="log-search-count">
          {{ !searchQuery.trim() ? '' : matches.length ? `${currentMatch + 1}/${matches.length}` : 'No results' }}
        </span>
        <button type="button" title="Previous result" aria-label="Previous result" :disabled="!matches.length" @click="stepMatch(-1)">↑</button>
        <button type="button" title="Next result" aria-label="Next result" :disabled="!matches.length" @click="stepMatch(1)">↓</button>
      </div>
      <div class="console-jump">
        <button type="button" title="Search in log" aria-label="Search in log" :aria-expanded="searchOpen"
                @click="searchOpen ? closeSearch() : openSearch()">
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.5 10.5 L14 14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        </button>
        <a :href="consoleTextUrl" target="_blank" rel="noopener"
           title="Open log as plain text in a new tab" aria-label="Open log as plain text in a new tab">
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path d="M6 3 H3 a1 1 0 0 0 -1 1 v9 a1 1 0 0 0 1 1 h9 a1 1 0 0 0 1 -1 V10 M9 2 h5 v5 M14 2 L8.5 7.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </a>
        <template v-if="canScroll">
          <button type="button" title="Jump to top" aria-label="Jump to top" @click="scrollLog('top')">↑</button>
          <button type="button" title="Jump to bottom" aria-label="Jump to bottom" @click="scrollLog('bottom')">↓</button>
        </template>
      </div>
      <pre v-if="isLoading || showRaw || !rawOutput" ref="log" class="console-log"><template
        v-if="!isLoading && rawOutput && searchOpen && searchQuery.trim()"
      ><template v-for="(part, i) in highlightParts('raw', rawOutput)" :key="i"><mark
          v-if="part.matchIndex !== undefined" :data-match="part.matchIndex"
          :class="{ current: part.matchIndex === currentMatch }">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></template><template v-else>{{
        isLoading ? 'Loading console log...' : (rawOutput || '(empty)')
      }}</template></pre>
      <div v-else ref="log" class="console-log">
        <template v-for="row in rows" :key="row.key">
          <button
            v-if="row.type === 'header'"
            type="button"
            class="log-header"
            :class="{
              error: isFailed(row.block),
              skipped: row.block.skipReason,
              empty: isEmpty(row.block),
            }"
            :style="{ '--depth': row.depth }"
            :disabled="isEmpty(row.block)"
            @click="toggle(row.block)"
          >
            <span class="log-chevron">{{ isEmpty(row.block) ? '' : expanded.has(row.block.id) ? '▾' : '▸' }}</span>
            <span v-if="row.block.kind === 'branch'" class="log-kind">parallel</span>
            <span class="log-title"><template v-for="(part, i) in highlightParts(row.key, row.block.title)" :key="i"><mark
              v-if="part.matchIndex !== undefined" :data-match="part.matchIndex"
              :class="{ current: part.matchIndex === currentMatch }">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
            <span v-if="row.block.skipReason" class="log-note">skipped due to {{ row.block.skipReason }}</span>
            <span v-else-if="row.block.open && isStreaming" class="log-note running">running…</span>
            <span v-if="!expanded.has(row.block.id) && row.block.lineCount" class="log-note">
              {{ row.block.lineCount }} {{ row.block.lineCount === 1 ? 'line' : 'lines' }}
            </span>
            <span v-if="blockDuration(row.block) !== undefined" class="log-note log-duration">{{ blockDurationText(row.block) }}</span>
          </button>
          <button v-else-if="row.type === 'more'" type="button" class="log-more" :style="{ '--depth': row.depth }"
                  @click="showAllLines.add(row.block.id)">
            ↑ {{ row.hidden === undefined ? 'Show earlier lines' : `Show ${row.hidden} earlier ${row.hidden === 1 ? 'line' : 'lines'}` }}
          </button>
          <div v-else-if="row.type === 'segment'" class="log-segment" :class="row.kind" :style="{ '--depth': row.depth }"><template
            v-for="(part, i) in highlightParts(row.key, row.text)" :key="i"><mark
              v-if="part.matchIndex !== undefined" :data-match="part.matchIndex"
              :class="{ current: part.matchIndex === currentMatch }">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></div>
          <div v-else class="log-segment log-message" :style="{ '--depth': row.depth }">{{ row.text }}</div>
        </template>
      </div>
    </div>
  </div>
</template>

<script lang="ts" src="./BuildConsoleOutput.ts"></script>

<style scoped src="./BuildConsoleOutput.css"></style>
