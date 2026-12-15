import type { JenkinsBuild, JenkinsStageTiming } from "#app/api/JenkinsApi.ts";
import { useFlowNodeLogs, type FlowNodeLog } from "#app/composables/useFlowNodeLogs.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { ConsoleLogParser, stripConsoleMarkup } from "#app/utils/consoleLog.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { effectScope, markRaw, onScopeDispose, reactive, ref, shallowReactive, type EffectScope } from "vue";

/** Everything the generic BuildConsoleOutput component renders for one build */
export interface BuildConsoleState {
	/** The combined log without hidden console notes and ANSI colors */
	rawOutput: string;
	isLoading: boolean;
	/** The log is still being streamed (the build may print more) */
	isStreaming: boolean;
	error: string | null;
	/**
	 * The combined log parsed into blocks; the parser mutates plain objects,
	 * so version changes whenever it has parsed new output
	 */
	parser: ConsoleLogParser;
	version: number;
	/** Logs of the flow nodes (steps) loaded so far, by node id */
	flowNodeLogs: ReadonlyMap<string, FlowNodeLog>;
	/** Changes whenever a flow node log changed */
	flowNodeVersion: number;
	/** Stage durations from the Pipeline Stage View plugin, if available */
	stageTimings: JenkinsStageTiming[];
	/** Ticks every second while streaming, for the duration of running blocks */
	now: number;
	/** The build's console page in Jenkins */
	consoleUrl: string;
	/** The log as plain text (Jenkins' consoleText), as reached through the app */
	consoleTextUrl: string;
}

interface Entry {
	scope: EffectScope;
	users: number;
	/** Flow nodes whose logs are on screen, continued while their steps run */
	visibleFlowNodes: string[];
	loadFlowNodes: (windowed: string[][], full: string[], minLines: number) => void;
	dispose: () => void;
}

/** How often the logs of running steps are continued */
const FLOW_NODE_REFRESH_MS = 2000;
/** How often the stage timings are refreshed while the build runs */
const TIMINGS_REFRESH_MS = 5000;

/**
 * Console logs of the builds in a list: the combined log streamed from
 * Jenkins and parsed into blocks, the logs of single flow nodes (steps)
 * loaded on demand, and the stage timings for the block durations.
 * Wired up by the owning view (BranchView, HomeView), which passes the state
 * through BranchDetails to the generic BuildConsoleOutput component as props
 * and calls loadFlowNodes from its event.
 *
 * A build's log is only streamed while its console panel is shown
 * (showConsole/hideConsole from the panel's mount/unmount), like the
 * component did on its own before; several panels can be open at once, and
 * panels of the same build share one stream.
 */
export function useBuildConsole() {
	const jenkins = useJenkinsApi();

	/**
	 * Console state by build URL; only builds whose panel is shown have an entry.
	 * Shallow: the states are reactive themselves, and their parser must not be
	 * wrapped in another proxy.
	 */
	const consoleStates = shallowReactive(new Map<string, BuildConsoleState>());
	const entries = new Map<string, Entry>();

	function showConsole(build: JenkinsBuild) {
		const existing = entries.get(build.url);
		if (existing) {
			existing.users++;
			return;
		}

		const scope = effectScope();
		const entry = scope.run(() => createEntry(build, scope));
		if (!entry) return;
		entries.set(build.url, entry);
	}

	function createEntry(build: JenkinsBuild, scope: EffectScope): Entry {
		const rawOutput = ref("");
		const isLoading = ref(true);
		const isStreaming = ref(false);
		const error = ref<string | null>(null);
		const parser = new ConsoleLogParser();
		const version = ref(0);
		/*
		 * Content of the blocks of a pipeline: the logs of their flow nodes (steps), loaded when a
		 * block is shown and continued while its steps run. Without flow node notes in the log (no
		 * pipeline, old format) the content comes from the combined log.
		 */
		const flowNodeLogs = useFlowNodeLogs(build);
		/*
		 * Durations of the blocks: the log has no timestamps, so they come from the stage timings
		 * of the Pipeline Stage View plugin, refreshed while the build runs. now ticks for
		 * running blocks.
		 */
		const stageTimings = ref<JenkinsStageTiming[]>([]);
		const now = ref(Date.now());

		const state: BuildConsoleState = reactive({
			rawOutput,
			isLoading,
			isStreaming,
			error,
			// The parser and the flow node logs mutate plain objects; version/
			// flowNodeVersion tell Vue when to rebuild the rows, so no proxies
			parser: markRaw(parser),
			version,
			flowNodeLogs: markRaw(flowNodeLogs.logs),
			flowNodeVersion: flowNodeLogs.version,
			stageTimings,
			now,
			consoleUrl: build.url + "console",
			consoleTextUrl: jenkins.buildConsoleTextUrl(build),
		});
		consoleStates.set(build.url, state);

		let stopStreaming: (() => void) | undefined;
		let flowNodeTimer: ReturnType<typeof setInterval> | undefined;
		let timingsTimer: ReturnType<typeof setTimeout> | undefined;
		let clockTimer: ReturnType<typeof setInterval> | undefined;
		let disposed = false;

		async function loadStageTimings() {
			try {
				stageTimings.value = await jenkins.getStageTimings(build);
			} catch {
				// Durations are optional; keep the last known ones
			}
		}

		async function refreshStageTimings() {
			await loadStageTimings();
			if (isStreaming.value && !disposed) timingsTimer = setTimeout(refreshStageTimings, TIMINGS_REFRESH_MS);
		}

		async function appendOutput(chunk: string) {
			// Without hidden console notes and ANSI colors (e.g. from the AnsiColor plugin)
			rawOutput.value += stripConsoleMarkup(chunk);
			await parser.append(chunk);
			version.value++;
			isLoading.value = false;
		}

		async function finishOutput() {
			await parser.finish();
			version.value++;
			isLoading.value = false;
			isStreaming.value = false;
			clearInterval(clockTimer);
			// Last output of the steps that were still running
			clearInterval(flowNodeTimer);
			flowNodeLogs.refreshRunning(entry.visibleFlowNodes);
			// Final durations of the stages
			clearTimeout(timingsTimer);
			loadStageTimings();
		}

		const entry: Entry = {
			scope,
			users: 1,
			visibleFlowNodes: [],
			// Load the logs of flow nodes as their blocks are shown: in the
			// rolling window of a running build only their ends
			loadFlowNodes(windowed, full, minLines) {
				entry.visibleFlowNodes = [...windowed.flat(), ...full];
				windowed.forEach((ids) => flowNodeLogs.loadTail(ids, minLines));
				flowNodeLogs.loadFull(full);
			},
			dispose() {
				disposed = true;
				stopStreaming?.();
				clearTimeout(timingsTimer);
				clearInterval(clockTimer);
				clearInterval(flowNodeTimer);
			},
		};

		isStreaming.value = true;
		refreshStageTimings();
		clockTimer = setInterval(() => (now.value = Date.now()), 1000);
		flowNodeTimer = setInterval(() => flowNodeLogs.refreshRunning(entry.visibleFlowNodes), FLOW_NODE_REFRESH_MS);
		stopStreaming = jenkins.streamBuildConsoleOutput(build, appendOutput, {
			onDone: finishOutput,
			onError: (err) => {
				isLoading.value = false;
				isStreaming.value = false;
				clearInterval(clockTimer);
				clearInterval(flowNodeTimer);
				error.value = errorMessage(err);
			},
		});

		return entry;
	}

	function hideConsole(build: JenkinsBuild) {
		const entry = entries.get(build.url);
		if (!entry || --entry.users > 0) return;
		entries.delete(build.url);
		consoleStates.delete(build.url);
		// Stops the log stream and the timers
		entry.dispose();
		entry.scope.stop();
	}

	function loadFlowNodes(build: JenkinsBuild, windowed: string[][], full: string[], minLines: number) {
		entries.get(build.url)?.loadFlowNodes(windowed, full, minLines);
	}

	// The view goes away with panels still open: stop their streams and timers
	onScopeDispose(() => {
		for (const entry of entries.values()) {
			entry.dispose();
			entry.scope.stop();
		}
		entries.clear();
		consoleStates.clear();
	});

	return { consoleStates, showConsole, hideConsole, loadFlowNodes };
}
