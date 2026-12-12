<script setup lang="ts">
import { errorMessage } from '#app/utils/errors.ts';
import { ConsoleLogParser, stripConsoleMarkup, type LogBlock, type LogLineKind } from '#app/utils/consoleLog.ts';
import type { JenkinsBuild, JenkinsStageTiming } from '#app/api/JenkinsApi.ts';
import { formatDuration } from '#app/utils/format.ts';
import { useFlowNodeLogs } from '#app/composables/useFlowNodeLogs.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { computed, nextTick, onMounted, onUnmounted, onUpdated, reactive, ref, useTemplateRef, watch } from 'vue';

const props = defineProps<{
  build: JenkinsBuild;
}>();

const jenkins = useJenkinsApi();

const rawOutput = ref('');
const isLoading = ref(true);
const isStreaming = ref(false);
const error = ref<string | null>(null);
const showRaw = ref(false);
const logElement = useTemplateRef<HTMLElement>('log');

// The parser mutates plain objects; version tells Vue when to rebuild the rows
const parser = new ConsoleLogParser();
const version = ref(0);
// Blocks start collapsed
const expanded = reactive(new Set<number>());

let stopStreaming: (() => void) | undefined;

/*
 * Content of the blocks of a pipeline: the logs of their flow nodes (steps), loaded when a block
 * is shown and continued while its steps run. Without flow node notes in the log (no pipeline,
 * old format) the content comes from the combined log.
 */
const FLOW_NODE_REFRESH_MS = 2000;
const flowNodeLogs = useFlowNodeLogs(props.build);
let flowNodeTimer: ReturnType<typeof setInterval> | undefined;

const usesFlowNodeLogs = computed(() => {
  void version.value;
  return parser.hasFlowNodes;
});

/*
 * Durations of the blocks: the log has no timestamps, so they come from the stage timings of
 * the Pipeline Stage View plugin, refreshed while the build runs. now ticks for running blocks.
 */
const TIMINGS_REFRESH_MS = 5000;
const stageTimings = ref<JenkinsStageTiming[]>([]);
const now = ref(Date.now());
let timingsTimer: ReturnType<typeof setTimeout> | undefined;
let clockTimer: ReturnType<typeof setInterval> | undefined;
let unmounted = false;

async function loadStageTimings() {
  try {
    stageTimings.value = await jenkins.getStageTimings(props.build);
  } catch {
    // Durations are optional; keep the last known ones
  }
}

async function refreshStageTimings() {
  await loadStageTimings();
  if (isStreaming.value && !unmounted) timingsTimer = setTimeout(refreshStageTimings, TIMINGS_REFRESH_MS);
}

/** Stage timing per block id: the n-th block with a name gets the n-th stage of that name */
const timingByBlock = computed(() => {
  void version.value;
  const byName = new Map<string, JenkinsStageTiming[]>();
  stageTimings.value.forEach((timing) => byName.set(timing.name, [...(byName.get(timing.name) ?? []), timing]));

  const result = new Map<number, JenkinsStageTiming>();
  for (const block of parser.blocks()) {
    if (block.kind !== 'stage' && block.kind !== 'branch') continue;
    const timing = byName.get(block.title)?.shift();
    if (timing) result.set(block.id, timing);
  }
  return result;
});

/** The block, or a stage in it, printed an error or failed according to Jenkins */
function isFailed(block: LogBlock): boolean {
  void flowNodeLogs.version.value;
  if (block.hasError) return true;
  const failed = (b: LogBlock): boolean =>
    timingByBlock.value.get(b.id)?.status === 'FAILED' ||
    b.items.some(i => i.type === 'flowNode' && flowNodeLogs.logs.get(i.id)?.hasError) ||
    b.children.some(c => c.type === 'block' && failed(c));
  return failed(block);
}

/** Nothing to expand */
function isEmpty(block: LogBlock): boolean {
  return usesFlowNodeLogs.value ? block.items.length === 0 : block.children.length === 0;
}

/** Duration of a block in ms, if known */
function blockDuration(block: LogBlock): number | undefined {
  if (block.skipReason) return undefined;

  if (block.kind === 'preamble') {
    // From the start of the build to the start of the first stage
    const first = stageTimings.value[0];
    if (first) return Math.max(0, first.startTimeMillis - props.build.timestamp);
    return block.open && isStreaming.value ? now.value - props.build.timestamp : undefined;
  }

  const timing = timingByBlock.value.get(block.id);
  if (!timing || timing.status === 'NOT_EXECUTED') return undefined;
  return Math.max(0, blockEnd(block) - timing.startTimeMillis);
}

/**
 * End of a block: Jenkins reports a stage with parallel branches as ended once it started them,
 * so it lasts until its last nested block ended
 */
function blockEnd(block: LogBlock): number {
  const timing = timingByBlock.value.get(block.id);
  let end = 0;
  if (timing && timing.status !== 'NOT_EXECUTED') {
    const running = timing.status === 'IN_PROGRESS' || timing.status === 'PAUSED_PENDING_INPUT';
    end = running ? Math.max(timing.startTimeMillis + timing.durationMillis, now.value) : timing.startTimeMillis + timing.durationMillis;
  }
  for (const child of block.children) {
    if (child.type === 'block') end = Math.max(end, blockEnd(child));
  }
  return end;
}

/*
 * While the build runs, an expanded block shows only the last lines of its own output, like a
 * rolling window, and only the ends of its flow node logs are loaded; a button at its top shows
 * the earlier lines. Once the build ended, everything.
 */
const LIVE_WINDOW_LINES = 10;
const showAllLines = reactive(new Set<number>());

type Row =
  | { type: 'header'; key: string; depth: number; block: LogBlock }
  | { type: 'more'; key: string; depth: number; block: LogBlock; hidden?: number }
  | { type: 'segment'; key: string; depth: number; kind: LogLineKind; text: string }
  | { type: 'message'; key: string; depth: number; text: string };

/**
 * The visible part of the block tree as a flat list of rows, leaving out the content of collapsed
 * blocks, and the flow nodes whose logs it shows: per windowed block, and completely
 */
const view = computed(() => {
  void version.value;
  void flowNodeLogs.version.value;
  const rows: Row[] = [];
  const windowedFlowNodes: string[][] = [];
  const fullFlowNodes: string[] = [];

  const isWindowed = (block: LogBlock) => isStreaming.value && block !== parser.root && !showAllLines.has(block.id);

  const header = (block: LogBlock, depth: number) => {
    rows.push({ type: 'header', key: `b${block.id}`, depth, block });
    if (expanded.has(block.id)) visit(block, depth + 1);
  };

  /**
   * Content from the logs of the flow nodes. True if earlier output of the block is known to be
   * left out: a log was loaded only from its end, or older flow nodes weren't loaded because the
   * newer ones fill the window. Flow nodes still loading don't count: most of them print nothing.
   */
  const visitItems = (block: LogBlock, depth: number): boolean => {
    const windowed = isWindowed(block);
    const before = rows.length;
    const ids: string[] = [];
    let missing = false;
    let partial = false;
    let ownLines = 0;

    const pushSegment = (key: string, kind: LogLineKind, text: string) => {
      rows.push({ type: 'segment', key, depth, kind, text });
      ownLines += text.split('\n').length;
    };

    for (const item of block.items) {
      if (item.type === 'block') {
        if (item.block.kind !== 'preamble' || item.block.items.length > 0) header(item.block, depth);
      } else if (item.type === 'segment') {
        pushSegment(`s${item.segment.id}`, item.segment.kind, item.segment.text);
      } else {
        ids.push(item.id);
        const log = flowNodeLogs.logs.get(item.id);
        if (!log) missing = true;
        else if (log.failed) rows.push({ type: 'message', key: `f${item.id}`, depth, text: 'The output of a step could not be loaded.' });
        else {
          if (log.from > 0) partial = true;
          log.segments.forEach(s => pushSegment(s.key, s.kind, s.text));
        }
      }
    }

    if (windowed) windowedFlowNodes.push(ids);
    else fullFlowNodes.push(...ids);

    const hasContent = rows.length > before;
    // In the window, older flow nodes stay unloaded once the newer ones have enough lines
    if (missing && (!windowed || !hasContent)) rows.push({ type: 'message', key: `l${block.id}`, depth, text: 'Loading…' });
    else if (!hasContent && block !== parser.root) rows.push({ type: 'message', key: `e${block.id}`, depth, text: 'No output' });

    return partial || (missing && ownLines >= LIVE_WINDOW_LINES);
  };

  /** Content from the combined log */
  const visitChildren = (block: LogBlock, depth: number) => {
    for (const child of block.children) {
      if (child.type === 'segment') {
        rows.push({ type: 'segment', key: `s${child.id}`, depth, kind: child.kind, text: child.text });
      } else if (child.kind === 'preamble' && !parser.isPipeline) {
        // Not a pipeline (e.g. freestyle job): plain output without groups
        visitChildren(child, depth);
      } else if (child.children.length > 0 || child.kind !== 'preamble') {
        header(child, depth);
      }
    }
  };

  /**
   * Rolling window: leaves out all but the last lines of the block's own output (not of nested
   * blocks). incomplete: earlier output wasn't loaded, so the number of hidden lines is unknown.
   */
  const applyLiveWindow = (block: LogBlock, start: number, depth: number, incomplete: boolean) => {
    const content = rows.slice(start);
    const isOwnOutput = (row: Row) => row.type === 'segment' && row.depth === depth;
    const total = content.reduce((n, row) => n + (row.type === 'segment' && isOwnOutput(row) ? row.text.split('\n').length : 0), 0);
    if (total <= LIVE_WINDOW_LINES && !incomplete) return;

    let toHide = Math.max(0, total - LIVE_WINDOW_LINES);
    const kept: Row[] = [];
    for (const row of content) {
      if (toHide > 0 && row.type === 'segment' && isOwnOutput(row)) {
        const lines = row.text.split('\n');
        if (lines.length <= toHide) {
          toHide -= lines.length;
          continue;
        }
        kept.push({ ...row, key: `${row.key}~`, text: lines.slice(toHide).join('\n') });
        toHide = 0;
        continue;
      }
      kept.push(row);
    }

    const hidden = incomplete ? undefined : total - LIVE_WINDOW_LINES;
    // Nothing to show yet: no button above "Loading…"
    const onlyLoading = kept.length === 1 && kept[0].type === 'message' && kept[0].key.startsWith('l');
    rows.splice(start, content.length, ...(onlyLoading ? [] : [{ type: 'more' as const, key: `m${block.id}`, depth, block, hidden }]), ...kept);
  };

  const visit = (block: LogBlock, depth: number) => {
    const start = rows.length;
    const incomplete = usesFlowNodeLogs.value ? visitItems(block, depth) : (visitChildren(block, depth), false);
    if (isWindowed(block)) applyLiveWindow(block, start, depth, incomplete);
  };

  visit(parser.root, 0);
  return { rows, windowedFlowNodes, fullFlowNodes };
});

const rows = computed(() => view.value.rows);

/** Flow nodes whose logs are on screen */
function visibleFlowNodes(): string[] {
  return [...view.value.windowedFlowNodes.flat(), ...view.value.fullFlowNodes];
}

// Load the logs of flow nodes as their blocks are shown: in the window only their ends
watch(view, ({ windowedFlowNodes, fullFlowNodes }) => {
  windowedFlowNodes.forEach(ids => flowNodeLogs.loadTail(ids, LIVE_WINDOW_LINES));
  flowNodeLogs.loadFull(fullFlowNodes);
});

const hasBlocks = computed(() => {
  void version.value;
  return parser.isPipeline;
});

function toggle(block: LogBlock) {
  if (expanded.has(block.id)) expanded.delete(block.id);
  else expanded.add(block.id);
}

function collapseAll() {
  expanded.clear();
}

function expandAll() {
  parser.blocks().forEach((block) => expanded.add(block.id));
}

function isScrolledToBottom(el: HTMLElement): boolean {
  return el.scrollHeight - el.scrollTop - el.clientHeight < 20;
}

async function scrollToBottomIf(follow: boolean) {
  if (!follow) return;
  await nextTick();
  logElement.value?.scrollTo({ top: logElement.value.scrollHeight });
}

// The jump buttons are shown only when the log is taller than its frame (something is expanded)
const canScroll = ref(false);

function updateCanScroll() {
  const el = logElement.value;
  canScroll.value = !!el && el.scrollHeight > el.clientHeight + 1;
  // Overlay scrollbars (mobile) take no width, classic ones (desktop) do:
  // the buttons measure their right offset from the scrollbar's inner edge
  el?.parentElement?.style.setProperty('--scrollbar-width', `${el.offsetWidth - el.clientWidth}px`);
}

// Content changes re-render the component; width changes (window resize) don't
onUpdated(updateCanScroll);
const logResize = new ResizeObserver(updateCanScroll);
watch(logElement, (el, previous) => {
  if (previous) logResize.unobserve(previous);
  if (el) logResize.observe(el);
  updateCanScroll();
});
onUnmounted(() => logResize.disconnect());

/* ----- Search in the log ----- */
const searchOpen = ref(false);
const searchQuery = ref('');
const searchInput = useTemplateRef<HTMLInputElement>('searchInput');
const currentMatch = ref(0);

interface SearchMatch { rowKey: string; occurrence: number }

/** Text a row is searched in */
function rowText(row: Row): string {
  return row.type === 'header' ? row.block.title : row.type === 'segment' || row.type === 'message' ? row.text : '';
}

const matches = computed<SearchMatch[]>(() => {
  const query = searchQuery.value.trim().toLowerCase();
  if (!searchOpen.value || !query) return [];
  const result: SearchMatch[] = [];
  const scan = (rowKey: string, text: string) => {
    const haystack = text.toLowerCase();
    let occurrence = 0;
    for (let at = haystack.indexOf(query); at !== -1; at = haystack.indexOf(query, at + query.length)) {
      result.push({ rowKey, occurrence: occurrence++ });
    }
  };
  if (showRaw.value) scan('raw', rawOutput.value);
  else rows.value.forEach((row) => scan(row.key, rowText(row)));
  return result;
});

const matchIndexByKey = computed(() => {
  const map = new Map<string, number>();
  matches.value.forEach((match, index) => map.set(`${match.rowKey}#${match.occurrence}`, index));
  return map;
});

interface TextPart { text: string; matchIndex?: number }

/** Splits text into plain and highlighted parts for the current search */
function highlightParts(rowKey: string, text: string): TextPart[] {
  const query = searchQuery.value.trim();
  if (!searchOpen.value || !query) return [{ text }];
  const haystack = text.toLowerCase();
  const needle = query.toLowerCase();
  const parts: TextPart[] = [];
  let from = 0;
  let occurrence = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + needle.length)) {
    if (at > from) parts.push({ text: text.slice(from, at) });
    parts.push({ text: text.slice(at, at + needle.length), matchIndex: matchIndexByKey.value.get(`${rowKey}#${occurrence++}`) });
    from = at + needle.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts.length ? parts : [{ text }];
}

async function scrollToMatch(index: number) {
  if (!matches.value.length) return;
  currentMatch.value = (index + matches.value.length) % matches.value.length;
  await nextTick();
  const el = logElement.value;
  const mark = el?.querySelector<HTMLElement>(`[data-match="${currentMatch.value}"]`);
  if (!el || !mark) return;
  const top = mark.offsetTop - el.clientHeight / 2 + mark.offsetHeight / 2;
  el.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}

function stepMatch(delta: number) {
  scrollToMatch(currentMatch.value + delta);
}

/*
 * Searching expands every block (and the live window), so hits in collapsed
 * blocks become visible; their flow node logs then load and matches update.
 */
let searchExpandedFor = '';
watch(searchQuery, async (query) => {
  if (!searchOpen.value || !query.trim()) return;
  if (searchExpandedFor !== query) {
    searchExpandedFor = query;
    expandAll();
    parser.blocks().forEach((block) => showAllLines.add(block.id));
  }
  currentMatch.value = 0;
  await nextTick();
  scrollToMatch(0);
});

// Matches can appear later, when flow node logs of expanded blocks finish loading
watch(matches, (now, before) => {
  if (searchOpen.value && searchQuery.value.trim() && before.length === 0 && now.length > 0) scrollToMatch(0);
  if (currentMatch.value >= now.length) currentMatch.value = Math.max(0, now.length - 1);
});

async function openSearch() {
  searchOpen.value = true;
  await nextTick();
  searchInput.value?.focus();
  searchInput.value?.select();
  if (searchQuery.value.trim()) scrollToMatch(currentMatch.value);
}

function closeSearch() {
  searchOpen.value = false;
  searchQuery.value = '';
  searchExpandedFor = '';
}

function onLogKeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
    event.preventDefault();
    openSearch();
  }
}

function onSearchKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault();
    stepMatch(event.shiftKey ? -1 : 1);
  } else if (event.key === 'Escape') {
    closeSearch();
  }
}

function scrollLog(to: 'top' | 'bottom') {
  const el = logElement.value;
  el?.scrollTo({ top: to === 'top' ? 0 : el.scrollHeight, behavior: 'smooth' });
}

async function appendOutput(chunk: string) {
  const el = logElement.value;
  // Follow the log only if the user hasn't scrolled up to read something
  const follow = !el || isScrolledToBottom(el);

  // Without hidden console notes and ANSI colors (e.g. from the AnsiColor plugin)
  rawOutput.value += stripConsoleMarkup(chunk);
  await parser.append(chunk);
  version.value++;
  isLoading.value = false;

  await scrollToBottomIf(follow);
}

async function finishOutput() {
  const el = logElement.value;
  const follow = !el || isScrolledToBottom(el);

  await parser.finish();
  version.value++;
  isLoading.value = false;
  isStreaming.value = false;
  clearInterval(clockTimer);
  // Last output of the steps that were still running
  clearInterval(flowNodeTimer);
  flowNodeLogs.refreshRunning(visibleFlowNodes());
  // Final durations of the stages
  clearTimeout(timingsTimer);
  loadStageTimings();

  scrollToBottomIf(follow);
}

onMounted(() => {
  isStreaming.value = true;
  refreshStageTimings();
  clockTimer = setInterval(() => (now.value = Date.now()), 1000);
  flowNodeTimer = setInterval(() => flowNodeLogs.refreshRunning(visibleFlowNodes()), FLOW_NODE_REFRESH_MS);
  stopStreaming = jenkins.streamBuildConsoleOutput(props.build, appendOutput, {
    onDone: finishOutput,
    onError: (err) => {
      isLoading.value = false;
      isStreaming.value = false;
      clearInterval(clockTimer);
      clearInterval(flowNodeTimer);
      error.value = errorMessage(err);
    },
  });
});

onUnmounted(() => {
  unmounted = true;
  stopStreaming?.();
  clearTimeout(timingsTimer);
  clearInterval(clockTimer);
  clearInterval(flowNodeTimer);
});
</script>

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
      <a :href="build.url + 'console'" target="_blank" rel="noopener">Open in Jenkins</a>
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
        <button type="button" title="Close search" aria-label="Close search" @click="closeSearch">✕</button>
      </div>
      <div class="console-jump">
        <button type="button" title="Search in log" aria-label="Search in log" @click="openSearch">
          <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.5 10.5 L14 14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        </button>
        <a :href="jenkins.buildConsoleTextUrl(build)" target="_blank" rel="noopener"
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
            <span v-if="blockDuration(row.block) !== undefined" class="log-note log-duration">{{ formatDuration(blockDuration(row.block)!) }}</span>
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

<style scoped>
.console-toolbar {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 1rem;
  font-size: 0.85rem;
  margin-bottom: 0.25rem;
}

.console-toolbar a,
.console-action {
  color: var(--color-link);
  text-decoration: none;
  background: none;
  border: none;
  padding: 0;
  font: inherit;
  cursor: pointer;
}

.console-toolbar a:hover,
button.console-action:hover {
  text-decoration: underline;
}

label.console-action {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
}

.console-status.streaming {
  color: var(--color-link);
}

.console-frame {
  position: relative;
}

.console-jump {
  position: absolute;
  top: 0.5rem;
  right: calc(0.5rem + var(--scrollbar-width, 0px));
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.console-jump button,
.console-jump a {
  display: flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  box-sizing: border-box;
}

.console-jump button {
  width: 1.9rem;
  height: 1.9rem;
  padding: 0;
  border: 1px solid #888;
  border-radius: 4px;
  background: #4a4a4a;
  color: #fff;
  font-size: 1.05rem;
  font-weight: bold;
  line-height: 1;
  cursor: pointer;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
}

.console-jump a {
  /* Extra gap below the search row: the open search frame ends above this button */
  margin-top: 0.45rem;
  width: 1.9rem;
  height: 1.9rem;
  border: 1px solid #888;
  border-radius: 4px;
  background: #4a4a4a;
  color: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.6);
}

.console-jump button:hover,
.console-jump a:hover {
  background: #666;
  border-color: #bbb;
}

/* Search bar over the full width of the log frame */
.log-search {
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
  right: calc(0.5rem + var(--scrollbar-width, 0px));
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  /* Exactly the search button's row: the X at the right end is that button, merged into the bar */
  height: 1.9rem;
  box-sizing: border-box;
  padding: 0 0 0 0.35rem;
  border: 1px solid #888;
  border-radius: 4px;
  background: #2d2d2d;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.6);
}

.log-search input {
  flex: 1;
  min-width: 0;
  height: 1.5rem;
  box-sizing: border-box;
  padding: 0 0.5rem;
  border: 1px solid #666;
  border-radius: 4px;
  background: #1e1e1e;
  color: #fff;
  font: inherit;
  font-size: 0.9rem;
}

.log-search-count {
  color: #bbb;
  font-size: 0.85rem;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.log-search button {
  width: 1.9rem;
  /* Full bar height, so prev/next/X line up with the merged search button slot */
  height: 100%;
  flex: 0 0 auto;
  padding: 0;
  border: 1px solid #666;
  border-radius: 4px;
  background: #4a4a4a;
  color: #fff;
  font-size: 0.95rem;
  line-height: 1;
  cursor: pointer;
}

.log-search button:hover:not(:disabled) {
  background: #666;
}

.log-search button:disabled {
  opacity: 0.45;
  cursor: default;
}

.console-log mark {
  background: #8a6d00;
  color: #fff;
  border-radius: 2px;
}

.console-log mark.current {
  background: #e8a33d;
  color: #1e1e1e;
}

.console-log {
  --indent: 1.25rem;
  margin: 0;
  max-height: 400px;
  /* Scrollbar always shown: expanding and collapsing doesn't change the width of the content */
  overflow-x: auto;
  overflow-y: scroll;
  /* Room for the jump buttons on the right, kept when they are hidden so the content doesn't shift */
  padding: 0.5rem 3rem 0.5rem 0.75rem;
  background: #1e1e1e;
  color: #ddd;
  border-radius: 4px;
  font-family: monospace, monospace;
  font-size: 0.85rem;
  line-height: 1.4;
  white-space: pre-wrap;
  word-break: break-all;
}

.log-segment,
.log-header,
.log-more {
  /* Indentation with a vertical guide line per level */
  padding-left: calc(var(--depth) * var(--indent));
  background-image: repeating-linear-gradient(
    to right,
    rgba(255, 255, 255, 0.12) 0 1px,
    transparent 1px var(--indent)
  );
  background-size: calc(var(--depth) * var(--indent)) 100%;
  background-position: 0.3rem 0;
  background-repeat: no-repeat;
}

.log-segment.command {
  color: #8ab4f8;
}

.log-segment.error {
  color: #f48771;
}

.log-more {
  display: block;
  width: 100%;
  margin: 0;
  border: none;
  padding-top: 0;
  padding-bottom: 0;
  font: inherit;
  text-align: left;
  color: #8ab4f8;
  background-color: transparent;
  cursor: pointer;
}

.log-more:hover {
  text-decoration: underline;
}

.log-message {
  color: #888;
  font-style: italic;
}

.log-header {
  display: flex;
  align-items: baseline;
  gap: 0.5rem;
  width: 100%;
  margin: 0;
  border: none;
  color: #fff;
  font: inherit;
  font-weight: bold;
  text-align: left;
  cursor: pointer;
  background-color: transparent;
}

.log-header:hover:not(:disabled) {
  background-color: rgba(255, 255, 255, 0.06);
}

.log-header:disabled {
  cursor: default;
}

.log-header.error .log-title {
  color: #f48771;
}

.log-header.skipped,
.log-header.empty {
  color: #888;
  font-weight: normal;
}

.log-chevron {
  display: inline-block;
  width: 0.75rem;
  color: #888;
}

.log-kind {
  font-weight: normal;
  font-size: 0.75rem;
  color: #888;
}

.log-note {
  font-weight: normal;
  color: #888;
}

.log-duration {
  margin-left: auto;
  padding-right: 0.25rem;
  font-variant-numeric: tabular-nums;
}

.log-note.running {
  color: var(--color-link);
}

.console-error {
  color: var(--color-error);
  text-align: center;
  padding: 0.5rem 0;
}
</style>
