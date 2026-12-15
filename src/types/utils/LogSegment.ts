import type { LogLineKind } from "#app/types/utils/LogLineKind.ts";

/** Consecutive output lines of the same kind, joined with "\n" */
export interface LogSegment {
	type: "segment";
	id: number;
	kind: LogLineKind;
	text: string;
}
