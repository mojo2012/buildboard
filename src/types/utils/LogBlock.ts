import type { BlockItem } from "#app/types/utils/BlockItem.ts";
import type { LogNode } from "#app/types/utils/LogNode.ts";

export interface LogBlock {
	type: "block";
	id: number;
	title: string;
	kind: "root" | "preamble" | "stage" | "branch" | "other";
	children: LogNode[];
	/** Still waiting for its closing "[Pipeline] }" */
	open: boolean;
	/** E.g. "when conditional", from 'Stage "Deploy" skipped due to when conditional' */
	skipReason?: string;
	/** Contains an error line, directly or in a nested block */
	hasError: boolean;
	/** Output lines, nested blocks included (from the combined log) */
	lineCount: number;
	parent?: LogBlock;
	/**
	 * In order: nested blocks, flow nodes whose output belongs here, and output outside of all
	 * flow nodes (before the pipeline starts and after it ended). Only for logs with notes.
	 */
	items: BlockItem[];
}
