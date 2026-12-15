import type { LogLineKind } from "#app/types/utils/LogLineKind.ts";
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
