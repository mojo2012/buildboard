/**
 * Parses a Jenkins console log into nested, collapsible blocks.
 *
 * Pipeline logs mark their structure with "[Pipeline]" lines:
 *
 *   [Pipeline] stage
 *   [Pipeline] { (Build)      ← opens a named block (stage, parallel branch)
 *   [Pipeline] sh
 *   + npm ci                  ← regular output
 *   [Pipeline] }              ← closes a block
 *   [Pipeline] // stage       ← closing comment
 *
 * Named blocks become groups. Unnamed blocks ("[Pipeline] {" of node, withEnv, dir, ...) add no
 * group of their own. All "[Pipeline]" lines are dropped from the output. Logs without these
 * markers (e.g. freestyle jobs) stay plain text.
 *
 * Every "[Pipeline]" line carries a hidden console note (NewNodeConsoleNote) with the id of its
 * flow node, the id of the enclosing block and, for "}", the id of the block it closes. With it
 * the structure is exact even when parallel branches interleave, and every block lists its flow
 * nodes (items): their own logs, loaded from Jenkins, are its exact content.
 *
 * The children of a block are its content read from the combined log, the fallback when the logs
 * of the flow nodes can't be loaded: output lines carry no note, so they go to the block of the
 * step that started last, leaving out steps of skipped stages (these only evaluate their "when"
 * condition and print nothing). Without notes the braces are matched as a stack, so output of
 * parallel branches goes to the branch opened last.
 *
 * Output before the first named block (trigger, Jenkinsfile checkout, agent allocation) goes into
 * the preamble block. Logs without pipeline markers should show its content without a group.
 */

export type LogLineKind = "text" | "command" | "error";

/** Consecutive output lines of the same kind, joined with "\n" */
export interface LogSegment {
	type: "segment";
	id: number;
	kind: LogLineKind;
	text: string;
}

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

export type LogNode = LogSegment | LogBlock;

export type BlockItem =
	| { type: "block"; block: LogBlock }
	| { type: "flowNode"; id: string }
	| { type: "segment"; segment: LogSegment };

/** Flow node ids from the hidden note of a "[Pipeline]" line */
export interface FlowNodeNote {
	id: string;
	/** Innermost enclosing block start ("{" lines and steps) */
	enclosing?: string;
	/** Block start this "}" closes */
	start?: string;
}

/** Hidden console note: ESC[8m ha:////<base64> ESC[0m */
const CONSOLE_NOTE = /\x1b\[8mha:\/\/\/\/([^\x1b]*)\x1b\[0m/g;
const ANSI_SEQUENCE = /\x1b\[[0-9;]*[A-Za-z]/g;

const PIPELINE_LINE = /^\[Pipeline\] (.*)$/;
const NAMED_BLOCK_START = /^\{ \((.*)\)$/;
const SKIPPED_STAGE = /^Stage "(.*)" skipped due to (.*)$/;
const FAILED_BRANCH = /^Failed in branch (.*)$/;
const COMMAND_LINE = /^\+ /;
const ERROR_LINE = /^(ERROR:|FATAL:|\[ERROR\])/;

/** Plain text of a log chunk: without hidden console notes and ANSI colors */
export function stripConsoleMarkup(text: string): string {
	return text.replace(CONSOLE_NOTE, "").replace(ANSI_SEQUENCE, "");
}

export function lineKind(line: string): LogLineKind {
	return ERROR_LINE.test(line) ? "error" : COMMAND_LINE.test(line) ? "command" : "text";
}

/**
 * Output of a single flow node (raw, as Jenkins sends it) as segments. Skip messages are left
 * out: the header of the skipped stage shows them.
 */
export function flowNodeSegments(rawText: string, keyPrefix: string): Array<{ key: string; kind: LogLineKind; text: string }> {
	const segments: Array<{ key: string; kind: LogLineKind; text: string }> = [];
	const text = stripConsoleMarkup(rawText).replace(/\r?\n$/, "");
	if (!text) return segments;

	for (const rawLine of text.split("\n")) {
		const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
		if (SKIPPED_STAGE.test(line)) continue;
		const kind = lineKind(line);
		const last = segments[segments.length - 1];
		if (last?.kind === kind) last.text += "\n" + line;
		else segments.push({ key: `${keyPrefix}-${segments.length}`, kind, text: line });
	}
	return segments;
}

interface FlowNode {
	/** Enclosing block start */
	parent?: string;
	/** Group of a named block start */
	block?: LogBlock;
	/** Stage merged into its branch of the same name: closing it doesn't close the branch */
	alias?: boolean;
}

export class ConsoleLogParser {
	readonly root: LogBlock;
	/** Output before the first named block */
	readonly preamble: LogBlock;
	/** The log contains "[Pipeline]" lines */
	isPipeline = false;
	private namedBlockSeen = false;
	/** Incomplete last line of the previous chunk */
	private pending = "";
	private nextId = 1;
	/** Chunks are processed one after another, as decoding notes is asynchronous */
	private queue: Promise<void> = Promise.resolve();

	/* Structure from notes */
	private readonly flowNodes = new Map<string, FlowNode>();
	/** Flow node whose block receives output lines */
	private outputNode?: string;
	/** Output outside of flow nodes: before the first one and after "End of Pipeline" */
	private firstFlowNodeSeen = false;
	private pipelineEnded = false;
	private runLevelSegment?: LogSegment;

	/* Structure without notes: open blocks, innermost last; null for unnamed blocks */
	private readonly stack: (LogBlock | null)[] = [];
	/** Name of the last pipeline step, e.g. "stage" or "parallel" */
	private lastStep = "";

	constructor() {
		this.root = this.createBlock("", "root");
		this.preamble = this.createBlock("Jenkins checkout", "preamble");
		this.preamble.parent = this.root;
		this.root.children.push(this.preamble);
		this.root.items.push({ type: "block", block: this.preamble });
	}

	/**
	 * Adds a chunk of the raw log (with console notes and ANSI colors); a trailing incomplete line
	 * is held back until it is complete. Resolves once the chunk is in the tree.
	 */
	append(chunk: string): Promise<void> {
		return this.enqueue(async () => {
			const lines = (this.pending + chunk).split("\n");
			this.pending = lines.pop() ?? "";
			await this.processLines(lines);
		});
	}

	/** Processes the held back line and closes all blocks, once the log is complete */
	finish(): Promise<void> {
		return this.enqueue(async () => {
			if (this.pending) await this.processLines([this.pending]);
			this.pending = "";
			this.preamble.open = false;
			this.blocks().forEach((block) => (block.open = false));
			this.stack.length = 0;
		});
	}

	/** The structure comes from notes; blocks list their flow nodes (items) */
	get hasFlowNodes(): boolean {
		return this.flowNodes.size > 0;
	}

	/** All blocks below the root, depth first */
	blocks(): LogBlock[] {
		const result: LogBlock[] = [];
		const visit = (block: LogBlock) => {
			for (const child of block.children) {
				if (child.type === "block") {
					result.push(child);
					visit(child);
				}
			}
		};
		visit(this.root);
		return result;
	}

	private enqueue(task: () => Promise<void>): Promise<void> {
		this.queue = this.queue.then(task, task);
		return this.queue;
	}

	private async processLines(lines: string[]): Promise<void> {
		// Only the notes of "[Pipeline]" lines describe flow nodes
		const encoded = new Set<string>();
		for (const line of lines) {
			if (!line.includes("[Pipeline] ")) continue;
			for (const match of line.matchAll(CONSOLE_NOTE)) encoded.add(match[1]);
		}
		const notes = new Map<string, FlowNodeNote | null>();
		await Promise.all([...encoded].map(async (note) => notes.set(note, await decodeFlowNodeNote(note))));

		for (const rawLine of lines) {
			let note: FlowNodeNote | undefined;
			for (const match of rawLine.matchAll(CONSOLE_NOTE)) note ??= notes.get(match[1]) ?? undefined;

			const plain = stripConsoleMarkup(rawLine);
			this.processLine(plain.endsWith("\r") ? plain.slice(0, -1) : plain, note);
		}
	}

	private processLine(line: string, note: FlowNodeNote | undefined): void {
		const pipelineMatch = line.match(PIPELINE_LINE);

		if (!pipelineMatch) {
			this.processOutputLine(line);
			return;
		}

		this.isPipeline = true;
		if (note) {
			this.processFlowNode(pipelineMatch[1], note);
		} else {
			this.processStackLine(pipelineMatch[1]);
		}
	}

	/** "[Pipeline]" line with its flow node: exact structure */
	private processFlowNode(content: string, note: FlowNodeNote): void {
		this.firstFlowNodeSeen = true;
		this.runLevelSegment = undefined;
		if (content === "End of Pipeline") this.pipelineEnded = true;

		if (content === "}" || content.startsWith("// ")) {
			// End nodes may print too (e.g. "Failed in branch ..."): in the block of their start
			if (note.start) this.blockOf(note.start).items.push({ type: "flowNode", id: note.id });
			if (content !== "}") return;

			const start = note.start ? this.flowNodes.get(note.start) : undefined;
			if (start?.block && !start.alias) start.block.open = false;
			// Output after the end of a block that was receiving it belongs to the enclosing block
			if (note.start && this.isWithin(this.outputNode, note.start)) this.outputNode = start?.parent;
			return;
		}

		const namedStart = content.match(NAMED_BLOCK_START);
		const node: FlowNode = { parent: note.enclosing };

		if (namedStart) {
			const { title, kind } = this.namedBlockInfo(namedStart[1]);
			const parent = this.blockOf(note.enclosing);

			if (kind === "stage" && parent.kind === "branch" && parent.title === title) {
				Object.assign(node, { block: parent, alias: true });
			} else {
				node.block = this.addBlock(title, kind, parent);
			}
		} else if (content !== "{") {
			this.lastStep = content;
		}

		this.flowNodes.set(note.id, node);
		const block = this.blockOf(note.id);
		block.items.push({ type: "flowNode", id: note.id });
		if (!this.isSkipped(block)) this.outputNode = note.id;
	}

	/** "[Pipeline]" line without a note: braces matched as a stack */
	private processStackLine(content: string): void {
		const namedStart = content.match(NAMED_BLOCK_START);

		if (namedStart) {
			const { title, kind } = this.namedBlockInfo(namedStart[1]);

			// Declarative parallel stages repeat the branch name: merge the stage into its branch
			const sameNamedBranch = this.stack.find((b) => b?.kind === "branch" && b.title === title);
			if (kind === "stage" && sameNamedBranch) {
				this.stack.push(sameNamedBranch);
				return;
			}

			// All branches of a parallel step open before their content: make them siblings
			const parent = kind === "branch" ? this.currentStackBlock((b) => b.kind !== "branch") : this.currentStackBlock();
			this.stack.push(this.addBlock(title, kind, parent));
		} else if (content === "{") {
			this.stack.push(null);
		} else if (content === "}") {
			const block = this.stack.pop();
			if (block) block.open = false;
		} else if (!content.startsWith("// ")) {
			this.lastStep = content;
		}
	}

	private processOutputLine(line: string): void {
		const skipped = line.match(SKIPPED_STAGE);
		if (skipped) {
			const stage = this.findOpenStage(skipped[1]);
			if (stage) {
				stage.skipReason = skipped[2];
				return;
			}
		}

		// Printed after the parallel step, the error itself comes later outside the stages
		const failedBranch = line.match(FAILED_BRANCH);
		if (failedBranch) {
			const branches = this.blocks().filter((b) => b.kind === "branch" && b.title === failedBranch[1]);
			for (let b = branches[branches.length - 1]; b; b = b.parent!) b.hasError = true;
		}

		const kind = lineKind(line);
		if (!this.firstFlowNodeSeen || this.pipelineEnded) this.addRunLevelLine(line, kind);

		const block = this.flowNodes.size > 0 ? this.blockOf(this.outputNode) : this.currentStackBlock();
		const last = block.children[block.children.length - 1];

		if (last?.type === "segment" && last.kind === kind) {
			last.text += "\n" + line;
		} else {
			block.children.push({ type: "segment", id: this.nextId++, kind, text: line });
		}

		for (let b: LogBlock | undefined = block; b; b = b.parent) {
			b.lineCount++;
			if (kind === "error") b.hasError = true;
		}
	}

	/** Output of no flow node goes to the items of the preamble (before) or the root (after) */
	private addRunLevelLine(line: string, kind: LogLineKind): void {
		const segment = this.runLevelSegment;
		if (segment?.kind === kind) {
			segment.text += "\n" + line;
			return;
		}
		this.runLevelSegment = { type: "segment", id: this.nextId++, kind, text: line };
		this.fallbackBlock().items.push({ type: "segment", segment: this.runLevelSegment });
	}

	private namedBlockInfo(name: string): { title: string; kind: LogBlock["kind"] } {
		const branch = name.match(/^Branch: (.*)$/);
		if (branch) return { title: branch[1], kind: "branch" };
		return { title: name, kind: this.lastStep === "stage" ? "stage" : "other" };
	}

	private addBlock(title: string, kind: LogBlock["kind"], parent: LogBlock): LogBlock {
		this.namedBlockSeen = true;
		this.preamble.open = false;
		const block = this.createBlock(title, kind);
		// The first named block ends the preamble, it isn't part of it
		const container = parent === this.preamble ? this.root : parent;
		block.parent = container;
		container.children.push(block);
		container.items.push({ type: "block", block });
		return block;
	}

	/** The group of the innermost named block around a flow node */
	private blockOf(nodeId: string | undefined): LogBlock {
		for (let id = nodeId; id; id = this.flowNodes.get(id)?.parent) {
			const block = this.flowNodes.get(id)?.block;
			if (block) return block;
		}
		return this.fallbackBlock();
	}

	/** The flow node is the given block start or lies inside it */
	private isWithin(nodeId: string | undefined, startId: string): boolean {
		for (let id = nodeId; id; id = this.flowNodes.get(id)?.parent) {
			if (id === startId) return true;
		}
		return false;
	}

	private isSkipped(block: LogBlock): boolean {
		for (let b: LogBlock | undefined = block; b; b = b.parent) {
			if (b.skipReason) return true;
		}
		return false;
	}

	/** The open stage of that name, the most recent one first */
	private findOpenStage(title: string): LogBlock | undefined {
		const candidates = this.blocks().filter(
			(b) => (b.kind === "stage" || b.kind === "branch") && b.title === title && b.open && !b.skipReason
		);
		return candidates[candidates.length - 1];
	}

	/** The innermost open named block (matching the filter), else the preamble or, after it, the root */
	private currentStackBlock(filter: (block: LogBlock) => boolean = () => true): LogBlock {
		for (let i = this.stack.length - 1; i >= 0; i--) {
			const block = this.stack[i];
			if (block && filter(block)) return block;
		}
		return this.fallbackBlock();
	}

	private fallbackBlock(): LogBlock {
		return this.namedBlockSeen ? this.root : this.preamble;
	}

	private createBlock(title: string, kind: LogBlock["kind"]): LogBlock {
		return { type: "block", id: this.nextId++, title, kind, children: [], items: [], open: true, hasError: false, lineCount: 0 };
	}
}

/**
 * Reads the flow node ids from an encoded console note, or null if it is another kind of note.
 *
 * Encoding (hudson.console.ConsoleNote): base64 of [byte -macLength, mac,] int length, then the
 * gzipped Java serialization of the note. A NewNodeConsoleNote has the String fields enclosing,
 * id and start, written in that order after the class descriptions.
 */
export async function decodeFlowNodeNote(base64: string): Promise<FlowNodeNote | null> {
	try {
		const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
		const macLength = -new Int8Array(bytes.buffer)[0];
		// Skip the MAC (if any) and the length of the serialized note
		const offset = macLength > 0 ? 1 + macLength + 4 : 4;

		const stream = new Blob([bytes.slice(offset)]).stream().pipeThrough(new DecompressionStream("gzip"));
		const body = new Uint8Array(await new Response(stream).arrayBuffer());
		const text = new TextDecoder("latin1").decode(body);
		if (!text.includes("NewNodeConsoleNote")) return null;

		// Field values follow the end of the class descriptions: TC_ENDBLOCKDATA (x), TC_NULL (p)
		let pos = text.lastIndexOf("xp") + 2;
		const values: (string | undefined)[] = [];
		const bodyView = new DataView(body.buffer);

		while (values.length < 3 && pos < body.length) {
			const tag = body[pos];
			if (tag === 0x70) {
				// TC_NULL
				values.push(undefined);
				pos += 1;
			} else if (tag === 0x74) {
				// TC_STRING: u16 length, then the (ASCII) characters
				const length = bodyView.getUint16(pos + 1);
				values.push(text.slice(pos + 3, pos + 3 + length));
				pos += 3 + length;
			} else if (tag === 0x71) {
				// TC_REFERENCE to an earlier object: not needed here
				values.push(undefined);
				pos += 5;
			} else {
				return null;
			}
		}

		const [enclosing, id, start] = values;
		return id ? { id, enclosing, start } : null;
	} catch {
		return null;
	}
}
