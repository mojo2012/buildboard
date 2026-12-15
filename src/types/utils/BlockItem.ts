import type { LogBlock } from "#app/types/utils/LogBlock.ts";
import type { LogSegment } from "#app/types/utils/LogSegment.ts";

export type BlockItem =
	| { type: "block"; block: LogBlock }
	| { type: "flowNode"; id: string }
	| { type: "segment"; segment: LogSegment };
