import type { JenkinsStageTiming } from "#app/types/api/JenkinsStageTiming.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import type { BuildConsoleState } from "#app/types/composables/BuildConsoleState.ts";
import { ConsoleLogParser } from "#app/types/utils/ConsoleLogParser.ts";
import type { LogBlock } from "#app/types/utils/LogBlock.ts";
import type { LogLineKind } from "#app/types/utils/LogLineKind.ts";
import { formatDuration } from "#app/utils/format.ts";
import { markRaw, nextTick, watch } from "vue";
import { Component, Prop, Ref, toNative } from "vue-facing-decorator";

/*
 * While the build runs, an expanded block shows only the last lines of its own output, like a
 * rolling window, and only the ends of its flow node logs are loaded; a button at its top shows
 * the earlier lines. Once the build ended, everything.
 */
const LIVE_WINDOW_LINES = 10;

type Row =
	| { type: "header"; key: string; depth: number; block: LogBlock }
	| { type: "more"; key: string; depth: number; block: LogBlock; hidden?: number }
	| { type: "segment"; key: string; depth: number; kind: LogLineKind; text: string }
	| { type: "message"; key: string; depth: number; text: string };

interface SearchMatch {
	rowKey: string;
	occurrence: number;
}

interface TextPart {
	text: string;
	matchIndex?: number;
}

/**
 * Console log of a build, grouped by stage. Generic: the owning view streams
 * and loads the state (useBuildConsole) and passes it in as props; shown/hidden
 * tell it to start/stop streaming, and loadFlowNodes asks it for the logs of
 * the flow nodes on screen. Grouping, search and scrolling are presentation
 * and stay here.
 */
@Component({
	emits: ["shown", "hidden", "loadFlowNodes"],
})
class BuildConsoleOutput extends AbstractComponent {
	/** The build's console page in Jenkins */
	@Prop({ type: String, required: true })
	public consoleUrl!: string;

	/** The log as plain text, opened in a new tab */
	@Prop({ type: String, required: true })
	public consoleTextUrl!: string;

	/** Start of the build, for the duration of the preamble block */
	@Prop({ type: Number, required: true })
	public buildTimestamp!: number;

	@Prop({ type: String, required: true })
	public rawOutput!: string;

	@Prop({ type: Boolean, required: true })
	public isLoading!: boolean;

	@Prop({ type: Boolean, required: true })
	public isStreaming!: boolean;

	@Prop({ type: [String, null], required: true })
	public error!: string | null;

	/** The parsed log; absent until the owning view has started streaming it */
	@Prop({ type: Object })
	public parser?: BuildConsoleState["parser"];

	/** Changes whenever the parser has parsed new output */
	@Prop({ type: Number, required: true })
	public version!: number;

	/** Logs of the flow nodes (steps) loaded so far, by node id */
	@Prop({ type: Map })
	public flowNodeLogs?: BuildConsoleState["flowNodeLogs"];

	/** Changes whenever a flow node log changed */
	@Prop({ type: Number, required: true })
	public flowNodeVersion!: number;

	@Prop({ type: Array, required: true })
	public stageTimings!: BuildConsoleState["stageTimings"];

	/** Ticks while streaming, for the duration of running blocks */
	@Prop({ type: Number, required: true })
	public now!: number;

	public showRaw = false;

	@Ref("log")
	private logElement?: HTMLElement;

	// Until the owning view passes the streamed state in, the log is empty
	private emptyParser = markRaw(new ConsoleLogParser());
	private emptyFlowNodeLogs: BuildConsoleState["flowNodeLogs"] = markRaw(new Map());

	// Blocks start collapsed
	public expanded = new Set<number>();
	public showAllLines = new Set<number>();

	// The jump buttons are shown only when the log is taller than its frame (something is expanded)
	public canScroll = false;
	private logResize!: ResizeObserver;
	private observedLogElement?: HTMLElement;

	/* ----- Search in the log ----- */
	public searchOpen = false;
	public searchQuery = "";
	public currentMatch = 0;

	@Ref("searchInput")
	private searchInput?: HTMLInputElement;

	private searchExpandedFor = "";

	private get effectiveParser(): BuildConsoleState["parser"] {
		return this.parser ?? this.emptyParser;
	}

	private get effectiveFlowNodeLogs(): BuildConsoleState["flowNodeLogs"] {
		return this.flowNodeLogs ?? this.emptyFlowNodeLogs;
	}

	public override async created(): Promise<void> {
		this.logResize = markRaw(new ResizeObserver(() => this.updateCanScroll()));

		// Load the logs of flow nodes as their blocks are shown: in the window only their ends
		watch(
			() => this.view,
			({ windowedFlowNodes, fullFlowNodes }) => {
				this.$emit("loadFlowNodes", windowedFlowNodes, fullFlowNodes, LIVE_WINDOW_LINES);
			},
		);

		/*
		 * Searching expands every block (and the live window), so hits in collapsed
		 * blocks become visible; their flow node logs then load and matches update.
		 */
		watch(
			() => this.searchQuery,
			async (query) => {
				if (!this.searchOpen || !query.trim()) return;
				if (this.searchExpandedFor !== query) {
					this.searchExpandedFor = query;
					this.expandAll();
					this.effectiveParser.blocks().forEach((block) => this.showAllLines.add(block.id));
				}
				this.currentMatch = 0;
				await nextTick();
				this.scrollToMatch(0);
			},
		);

		// Matches can appear later, when flow node logs of expanded blocks finish loading
		watch(
			() => this.matches,
			(now, before) => {
				if (this.searchOpen && this.searchQuery.trim() && before.length === 0 && now.length > 0) this.scrollToMatch(0);
				if (this.currentMatch >= now.length) this.currentMatch = Math.max(0, now.length - 1);
			},
		);

		/*
		 * Follow the log as new output arrives (version changes on every chunk and
		 * when the stream ends), but only if the user hasn't scrolled up to read
		 * something. The watcher runs before the new output is rendered, so the
		 * scroll position is still the one from before it arrived.
		 */
		watch(
			() => this.version,
			async () => {
				const el = this.logElement;
				const follow = !el || this.isScrolledToBottom(el);
				await this.scrollToBottomIf(follow);
			},
		);
	}

	public override async mounted(): Promise<void> {
		this.syncLogElement();
		this.$emit("shown");
		// Joining a log that is already streaming (the same build shown elsewhere)
		// starts at its end, like a freshly streamed one
		if (this.rawOutput) this.scrollToBottomIf(true);
	}

	// Content changes re-render the component; width changes (window resize) don't
	public override async updated(): Promise<void> {
		this.syncLogElement();
	}

	public override async unmounted(): Promise<void> {
		this.logResize.disconnect();
		this.$emit("hidden");
	}

	/*
	 * Content of the blocks of a pipeline: the logs of their flow nodes (steps), loaded when a block
	 * is shown and continued while its steps run. Without flow node notes in the log (no pipeline,
	 * old format) the content comes from the combined log.
	 */
	private get usesFlowNodeLogs(): boolean {
		void this.version;
		return this.effectiveParser.hasFlowNodes;
	}

	/*
	 * Durations of the blocks: the log has no timestamps, so they come from the stage timings of
	 * the Pipeline Stage View plugin, refreshed by the owning view while the build runs.
	 */
	/** Stage timing per block id: the n-th block with a name gets the n-th stage of that name */
	private get timingByBlock(): Map<number, JenkinsStageTiming> {
		void this.version;
		const byName = new Map<string, JenkinsStageTiming[]>();
		this.stageTimings.forEach((timing) => byName.set(timing.name, [...(byName.get(timing.name) ?? []), timing]));

		const result = new Map<number, JenkinsStageTiming>();
		for (const block of this.effectiveParser.blocks()) {
			if (block.kind !== "stage" && block.kind !== "branch") continue;
			const timing = byName.get(block.title)?.shift();
			if (timing) result.set(block.id, timing);
		}
		return result;
	}

	/** The block, or a stage in it, printed an error or failed according to Jenkins */
	public isFailed(block: LogBlock): boolean {
		void this.flowNodeVersion;
		if (block.hasError) return true;
		const failed = (b: LogBlock): boolean =>
			this.timingByBlock.get(b.id)?.status === "FAILED" ||
			b.items.some((i) => i.type === "flowNode" && this.effectiveFlowNodeLogs.get(i.id)?.hasError) ||
			b.children.some((c) => c.type === "block" && failed(c));
		return failed(block);
	}

	/** Nothing to expand */
	public isEmpty(block: LogBlock): boolean {
		return this.usesFlowNodeLogs ? block.items.length === 0 : block.children.length === 0;
	}

	/** Duration of a block in ms, if known */
	public blockDuration(block: LogBlock): number | undefined {
		if (block.skipReason) return undefined;

		if (block.kind === "preamble") {
			// From the start of the build to the start of the first stage
			const first = this.stageTimings[0];
			if (first) return Math.max(0, first.startTimeMillis - this.buildTimestamp);
			return block.open && this.isStreaming ? this.now - this.buildTimestamp : undefined;
		}

		const timing = this.timingByBlock.get(block.id);
		if (!timing || timing.status === "NOT_EXECUTED") return undefined;
		return Math.max(0, this.blockEnd(block) - timing.startTimeMillis);
	}

	/** Duration of a block as text; only shown when blockDuration() is known */
	public blockDurationText(block: LogBlock): string {
		return formatDuration(this.blockDuration(block)!);
	}

	/**
	 * End of a block: Jenkins reports a stage with parallel branches as ended once it started them,
	 * so it lasts until its last nested block ended
	 */
	private blockEnd(block: LogBlock): number {
		const timing = this.timingByBlock.get(block.id);
		let end = 0;
		if (timing && timing.status !== "NOT_EXECUTED") {
			const running = timing.status === "IN_PROGRESS" || timing.status === "PAUSED_PENDING_INPUT";
			end = running
				? Math.max(timing.startTimeMillis + timing.durationMillis, this.now)
				: timing.startTimeMillis + timing.durationMillis;
		}
		for (const child of block.children) {
			if (child.type === "block") end = Math.max(end, this.blockEnd(child));
		}
		return end;
	}

	/**
	 * The visible part of the block tree as a flat list of rows, leaving out the content of collapsed
	 * blocks, and the flow nodes whose logs it shows: per windowed block, and completely
	 */
	private get view(): { rows: Row[]; windowedFlowNodes: string[][]; fullFlowNodes: string[] } {
		void this.version;
		void this.flowNodeVersion;
		const parser = this.effectiveParser;
		const flowNodeLogs = this.effectiveFlowNodeLogs;
		const rows: Row[] = [];
		const windowedFlowNodes: string[][] = [];
		const fullFlowNodes: string[] = [];

		const isWindowed = (block: LogBlock) => this.isStreaming && block !== parser.root && !this.showAllLines.has(block.id);

		const header = (block: LogBlock, depth: number) => {
			rows.push({ type: "header", key: `b${block.id}`, depth, block });
			if (this.expanded.has(block.id)) visit(block, depth + 1);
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
				rows.push({ type: "segment", key, depth, kind, text });
				ownLines += text.split("\n").length;
			};

			for (const item of block.items) {
				if (item.type === "block") {
					if (item.block.kind !== "preamble" || item.block.items.length > 0) header(item.block, depth);
				} else if (item.type === "segment") {
					pushSegment(`s${item.segment.id}`, item.segment.kind, item.segment.text);
				} else {
					ids.push(item.id);
					const log = flowNodeLogs.get(item.id);
					if (!log) missing = true;
					else if (log.failed)
						rows.push({ type: "message", key: `f${item.id}`, depth, text: "The output of a step could not be loaded." });
					else {
						if (log.from > 0) partial = true;
						log.segments.forEach((s) => pushSegment(s.key, s.kind, s.text));
					}
				}
			}

			if (windowed) windowedFlowNodes.push(ids);
			else fullFlowNodes.push(...ids);

			const hasContent = rows.length > before;
			// In the window, older flow nodes stay unloaded once the newer ones have enough lines
			if (missing && (!windowed || !hasContent)) rows.push({ type: "message", key: `l${block.id}`, depth, text: "Loading…" });
			else if (!hasContent && block !== parser.root) rows.push({ type: "message", key: `e${block.id}`, depth, text: "No output" });

			return partial || (missing && ownLines >= LIVE_WINDOW_LINES);
		};

		/** Content from the combined log */
		const visitChildren = (block: LogBlock, depth: number) => {
			for (const child of block.children) {
				if (child.type === "segment") {
					rows.push({ type: "segment", key: `s${child.id}`, depth, kind: child.kind, text: child.text });
				} else if (child.kind === "preamble" && !parser.isPipeline) {
					// Not a pipeline (e.g. freestyle job): plain output without groups
					visitChildren(child, depth);
				} else if (child.children.length > 0 || child.kind !== "preamble") {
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
			const isOwnOutput = (row: Row) => row.type === "segment" && row.depth === depth;
			const total = content.reduce(
				(n, row) => n + (row.type === "segment" && isOwnOutput(row) ? row.text.split("\n").length : 0),
				0,
			);
			if (total <= LIVE_WINDOW_LINES && !incomplete) return;

			let toHide = Math.max(0, total - LIVE_WINDOW_LINES);
			const kept: Row[] = [];
			for (const row of content) {
				if (toHide > 0 && row.type === "segment" && isOwnOutput(row)) {
					const lines = row.text.split("\n");
					if (lines.length <= toHide) {
						toHide -= lines.length;
						continue;
					}
					kept.push({ ...row, key: `${row.key}~`, text: lines.slice(toHide).join("\n") });
					toHide = 0;
					continue;
				}
				kept.push(row);
			}

			const hidden = incomplete ? undefined : total - LIVE_WINDOW_LINES;
			// Nothing to show yet: no button above "Loading…"
			const onlyLoading = kept.length === 1 && kept[0].type === "message" && kept[0].key.startsWith("l");
			rows.splice(
				start,
				content.length,
				...(onlyLoading ? [] : [{ type: "more" as const, key: `m${block.id}`, depth, block, hidden }]),
				...kept,
			);
		};

		const visit = (block: LogBlock, depth: number) => {
			const start = rows.length;
			const incomplete = this.usesFlowNodeLogs ? visitItems(block, depth) : (visitChildren(block, depth), false);
			if (isWindowed(block)) applyLiveWindow(block, start, depth, incomplete);
		};

		visit(parser.root, 0);
		return { rows, windowedFlowNodes, fullFlowNodes };
	}

	public get rows(): Row[] {
		return this.view.rows;
	}

	public get hasBlocks(): boolean {
		void this.version;
		return this.effectiveParser.isPipeline;
	}

	public toggle(block: LogBlock): void {
		if (this.expanded.has(block.id)) this.expanded.delete(block.id);
		else this.expanded.add(block.id);
	}

	public collapseAll(): void {
		this.expanded.clear();
	}

	public expandAll(): void {
		this.effectiveParser.blocks().forEach((block) => this.expanded.add(block.id));
	}

	private isScrolledToBottom(el: HTMLElement): boolean {
		return el.scrollHeight - el.scrollTop - el.clientHeight < 20;
	}

	private async scrollToBottomIf(follow: boolean): Promise<void> {
		if (!follow) return;
		await nextTick();
		this.logElement?.scrollTo({ top: this.logElement.scrollHeight });
	}

	private updateCanScroll(): void {
		const el = this.logElement;
		this.canScroll = !!el && el.scrollHeight > el.clientHeight + 1;
		// Overlay scrollbars (mobile) take no width, classic ones (desktop) do:
		// the buttons measure their right offset from the scrollbar's inner edge
		el?.parentElement?.style.setProperty("--scrollbar-width", `${el.offsetWidth - el.clientWidth}px`);
	}

	/** Keeps the resize observer on the current log element (pre or div, depending on the view) */
	private syncLogElement(): void {
		const el = this.logElement;
		if (el !== this.observedLogElement) {
			if (this.observedLogElement) this.logResize.unobserve(this.observedLogElement);
			if (el) this.logResize.observe(el);
			this.observedLogElement = el;
		}
		this.updateCanScroll();
	}

	/** Text a row is searched in */
	private rowText(row: Row): string {
		return row.type === "header" ? row.block.title : row.type === "segment" || row.type === "message" ? row.text : "";
	}

	public get matches(): SearchMatch[] {
		const query = this.searchQuery.trim().toLowerCase();
		if (!this.searchOpen || !query) return [];
		const result: SearchMatch[] = [];
		const scan = (rowKey: string, text: string) => {
			const haystack = text.toLowerCase();
			let occurrence = 0;
			for (let at = haystack.indexOf(query); at !== -1; at = haystack.indexOf(query, at + query.length)) {
				result.push({ rowKey, occurrence: occurrence++ });
			}
		};
		if (this.showRaw) scan("raw", this.rawOutput);
		else this.rows.forEach((row) => scan(row.key, this.rowText(row)));
		return result;
	}

	private get matchIndexByKey(): Map<string, number> {
		const map = new Map<string, number>();
		this.matches.forEach((match, index) => map.set(`${match.rowKey}#${match.occurrence}`, index));
		return map;
	}

	/** Splits text into plain and highlighted parts for the current search */
	public highlightParts(rowKey: string, text: string): TextPart[] {
		const query = this.searchQuery.trim();
		if (!this.searchOpen || !query) return [{ text }];
		const haystack = text.toLowerCase();
		const needle = query.toLowerCase();
		const parts: TextPart[] = [];
		let from = 0;
		let occurrence = 0;
		for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + needle.length)) {
			if (at > from) parts.push({ text: text.slice(from, at) });
			parts.push({ text: text.slice(at, at + needle.length), matchIndex: this.matchIndexByKey.get(`${rowKey}#${occurrence++}`) });
			from = at + needle.length;
		}
		if (from < text.length) parts.push({ text: text.slice(from) });
		return parts.length ? parts : [{ text }];
	}

	private async scrollToMatch(index: number): Promise<void> {
		if (!this.matches.length) return;
		this.currentMatch = (index + this.matches.length) % this.matches.length;
		await nextTick();
		const el = this.logElement;
		const mark = el?.querySelector<HTMLElement>(`[data-match="${this.currentMatch}"]`);
		if (!el || !mark) return;
		const top = mark.offsetTop - el.clientHeight / 2 + mark.offsetHeight / 2;
		el.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
	}

	public stepMatch(delta: number): void {
		this.scrollToMatch(this.currentMatch + delta);
	}

	public async openSearch(): Promise<void> {
		this.searchOpen = true;
		await nextTick();
		this.searchInput?.focus();
		this.searchInput?.select();
		if (this.searchQuery.trim()) this.scrollToMatch(this.currentMatch);
	}

	public closeSearch(): void {
		this.searchOpen = false;
		this.searchQuery = "";
		this.searchExpandedFor = "";
	}

	public onLogKeydown(event: KeyboardEvent): void {
		if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
			event.preventDefault();
			this.openSearch();
		}
	}

	public onSearchKeydown(event: KeyboardEvent): void {
		if (event.key === "Enter") {
			event.preventDefault();
			this.stepMatch(event.shiftKey ? -1 : 1);
		} else if (event.key === "Escape") {
			this.closeSearch();
		}
	}

	public scrollLog(to: "top" | "bottom"): void {
		const el = this.logElement;
		el?.scrollTo({ top: to === "top" ? 0 : el.scrollHeight, behavior: "smooth" });
	}
}

export default toNative(BuildConsoleOutput);
