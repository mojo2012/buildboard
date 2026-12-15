import type { JenkinsBuild } from "#app/api/JenkinsApi.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { flowNodeSegments, type LogLineKind } from "#app/utils/consoleLog.ts";
import { ref } from "vue";

/** Output of one flow node (step) of a pipeline build, completely or only its end */
export interface FlowNodeLog {
	raw: string;
	/** Byte offset raw starts at: 0 if complete, more if only the end was loaded */
	from: number;
	/** Byte offset to continue reading from */
	size: number;
	/** The step is still running and may print more */
	running: boolean;
	/** Loading failed; the content is unknown */
	failed: boolean;
	segments: Array<{ key: string; kind: LogLineKind; text: string }>;
	lineCount: number;
	hasError: boolean;
}

/** Requests at the same time, so expanding a large block doesn't flood Jenkins */
const MAX_CONCURRENT = 6;
/** Size of the end of a log loaded for the rolling window: enough for a few lines */
const TAIL_BYTES = 8 * 1024;

type Mode = "tail" | "full" | "continue";

/**
 * Logs of single flow nodes, loaded on demand: only their end for the rolling window of a running
 * build, completely otherwise, and continued while their steps run. version changes whenever a
 * log changed.
 */
export function useFlowNodeLogs(build: JenkinsBuild) {
	const jenkins = useJenkinsApi();
	const logs = new Map<string, FlowNodeLog>();
	const version = ref(0);

	/* Request queue: one request per flow node at a time, at most MAX_CONCURRENT overall */
	const pending = new Map<string, Promise<void>>();
	const queue: Array<() => void> = [];
	let active = 0;

	function request(id: string, mode: Mode): Promise<void> {
		const running = pending.get(id);
		if (running) return running;

		const promise = new Promise<void>((resolve) => {
			queue.push(() => {
				active++;
				fetchLog(id, mode).finally(() => {
					active--;
					pending.delete(id);
					resolve();
					pump();
				});
			});
		});
		pending.set(id, promise);
		pump();
		return promise;
	}

	function pump() {
		while (active < MAX_CONCURRENT && queue.length > 0) queue.shift()!();
	}

	async function fetchLog(id: string, mode: Mode) {
		const previous = logs.get(id);

		try {
			let from = 0;
			let start = 0;
			if (mode === "continue" && previous && !previous.failed) {
				from = previous.from;
				start = previous.size;
			} else if (mode === "tail") {
				// A negative offset returns no text, only the size
				const probe = await jenkins.getFlowNodeLog(build, id, -1);
				if (!probe) {
					// Node without a log (e.g. block start): remember it, don't ask again
					logs.set(id, { raw: "", from: 0, size: 0, running: false, failed: false, segments: [], lineCount: 0, hasError: false });
					version.value++;
					return;
				}
				from = start = Math.max(0, probe.size - TAIL_BYTES);
			}

			const chunk = await jenkins.getFlowNodeLog(build, id, start);
			let text = chunk?.text ?? "";
			// The end of a log starts within a line: drop that partial line
			if (mode === "tail" && from > 0) text = text.slice(text.indexOf("\n") + 1);

			const raw = (mode === "continue" && previous ? previous.raw : "") + text;
			const segments = flowNodeSegments(raw, `n${id}`);
			logs.set(id, {
				raw,
				from,
				size: chunk?.size ?? 0,
				running: chunk?.moreData ?? false,
				failed: false,
				segments,
				lineCount: segments.reduce((n, s) => n + s.text.split("\n").length, 0),
				hasError: segments.some((s) => s.kind === "error"),
			});
		} catch {
			// Keep what was shown so far; without anything the step is marked as failed to load
			if (!previous) {
				logs.set(id, { raw: "", from: 0, size: 0, running: false, failed: true, segments: [], lineCount: 0, hasError: false });
			}
		}
		version.value++;
	}

	/**
	 * Rolling window: loads the ends of the logs of a block's flow nodes (in log order), the
	 * newest first, until they hold minLines lines; older flow nodes aren't loaded.
	 */
	async function loadTail(ids: string[], minLines: number) {
		let lines = 0;
		for (const id of [...ids].reverse()) {
			if (!logs.has(id)) await request(id, "tail");
			lines += logs.get(id)?.lineCount ?? 0;
			if (lines >= minLines) return;
		}
	}

	/** Loads the complete logs of these flow nodes, unless they are complete already */
	function loadFull(ids: Iterable<string>) {
		for (const id of ids) {
			const log = logs.get(id);
			if (!log || log.from > 0) request(id, "full");
		}
	}

	/** Continues the logs of these flow nodes whose steps were still running */
	function refreshRunning(ids: Iterable<string>) {
		for (const id of ids) if (logs.get(id)?.running) request(id, "continue");
	}

	return { logs, version, loadTail, loadFull, refreshRunning };
}
