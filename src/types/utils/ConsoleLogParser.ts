import { CONSOLE_NOTE, NAMED_BLOCK_START, PIPELINE_LINE, SKIPPED_STAGE, FAILED_BRANCH, decodeFlowNodeNote, lineKind, stripConsoleMarkup } from "#app/utils/consoleLog.ts";
import type { FlowNodeNote } from "#app/types/utils/FlowNodeNote.ts";
import type { LogBlock } from "#app/types/utils/LogBlock.ts";
import type { LogLineKind } from "#app/types/utils/LogLineKind.ts";
import type { LogSegment } from "#app/types/utils/LogSegment.ts";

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
