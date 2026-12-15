import type { ConsoleLogParser } from "#app/types/utils/ConsoleLogParser.ts";
import type { FlowNodeLog } from "#app/types/composables/FlowNodeLog.ts";
import type { JenkinsStageTiming } from "#app/types/api/JenkinsStageTiming.ts";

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
