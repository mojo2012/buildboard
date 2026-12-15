import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";
import type { JenkinsParameterValues } from "#app/types/api/JenkinsParameterValues.ts";
import type { JenkinsPendingInput } from "#app/types/api/JenkinsPendingInput.ts";
import type { JenkinsQueuedItem } from "#app/types/api/JenkinsQueuedItem.ts";
import BuildConsoleOutput from "#app/components/BuildConsoleOutput.vue";
import BuildInfo from "#app/components/BuildInfo.vue";
import BuildParameters from "#app/components/BuildParameters.vue";
import ResultBadge from "#app/components/ResultBadge.vue";
import Spinner from "#app/components/Spinner.vue";
import Tabs from "#app/components/Tabs.vue";
import { itemRoute } from "#app/routing/itemRoutes.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import type { TabDefinition } from "#app/types/components/TabDefinition.ts";
import type { BuildConsoleState } from "#app/types/composables/BuildConsoleState.ts";
import type { BuildParametersState } from "#app/types/composables/BuildParametersState.ts";
import type { PendingBuildAction } from "#app/types/utils/PendingBuildAction.ts";
import { isStopAction, isWaitingForInput, startedBy } from "#app/utils/builds.ts";
import { formatDateTime, formatDuration, formatRelativeTime } from "#app/utils/format.ts";
import { displaySegments, fullNameFromUrl } from "#app/utils/itemNames.ts";
import { markRaw, watch } from "vue";
import { Component, Prop, toNative } from "vue-facing-decorator";
import { RouterLink } from "vue-router";

@Component({
	components: { BuildConsoleOutput, BuildInfo, BuildParameters, ResultBadge, Spinner, Tabs, RouterLink },
	emits: [
		"cancel",
		"forceStop",
		"delete",
		"cancelQueued",
		"consoleShown",
		"consoleHidden",
		"loadFlowNodes",
		"parametersShown",
		"parametersHidden",
		"updateInputValues",
		"submitInput",
		"abortInput",
	],
})
class BranchDetails extends AbstractComponent {
	/** Builds of the current page */
	@Prop({ type: Array, required: true })
	public builds!: JenkinsBuild[];

	/** Actions in progress, by build URL (cancel: until the build has stopped) */
	@Prop({ type: Map, required: true })
	public pendingActions!: ReadonlyMap<string, PendingBuildAction>;

	/** Builds waiting in the queue, listed first */
	@Prop({ type: Array })
	public queuedBuilds?: JenkinsQueuedItem[];

	/** Queue ids of waiting builds being removed from the queue */
	@Prop({ type: Set })
	public cancellingQueued?: ReadonlySet<number>;

	/** Shows the job of each build (lists across jobs, e.g. the start page) */
	@Prop({ type: Boolean })
	public showJob?: boolean;

	/** Parameters panel state by build URL, loaded by the owning view for the panels shown */
	@Prop({ type: Map, required: true })
	public parameterStates!: ReadonlyMap<string, BuildParametersState>;

	/** Console panel state by build URL, streamed by the owning view for the panels shown */
	@Prop({ type: Map, required: true })
	public consoleStates!: ReadonlyMap<string, BuildConsoleState>;

	public readonly buildTabs: TabDefinition[] = [
		{ id: "details", label: "Details" },
		{ id: "console", label: "Log" },
		{ id: "parameters", label: "Parameters" },
	];

	// UI state is kept by build URL, so it survives when the list is refreshed with new build objects
	private expandedBuilds = new Set<string>();
	public activeTabs: Record<string, string> = {};
	private autoOpenedBuilds = markRaw(new Set<string>());

	// Used by the template
	public readonly displaySegments = displaySegments;
	public readonly formatDateTime = formatDateTime;
	public readonly formatDuration = formatDuration;
	public readonly formatRelativeTime = formatRelativeTime;
	public readonly isWaitingForInput = isWaitingForInput;
	public readonly itemRoute = itemRoute;
	public readonly startedBy = startedBy;

	public override async created(): Promise<void> {
		// A build waiting for input opens its input form once, so nobody has to search for it
		watch(
			() => this.builds,
			(builds) => {
				for (const build of builds) {
					if (isWaitingForInput(build) && !this.autoOpenedBuilds.has(build.url)) {
						this.autoOpenedBuilds.add(build.url);
						this.expand(build, "parameters");
					}
				}
			},
			{ immediate: true },
		);
	}

	/** A stop (cancel, force stop, kill) was requested and the build hasn't ended yet */
	public isStopping(build: JenkinsBuild): boolean {
		const pending = this.pendingActions.get(build.url);
		return !!pending && isStopAction(pending.action);
	}

	public confirmKill(build: JenkinsBuild): void {
		if (
			confirm(
				`Kill build #${build.number}? It ends immediately, without cleanup (e.g. workspaces, locks, containers may be left behind).`,
			)
		) {
			this.forceStop(build, "kill");
		}
	}

	/** Console panel state of a build, once the owning view has started streaming it */
	public consoleState(build: JenkinsBuild): BuildConsoleState | undefined {
		return this.consoleStates.get(build.url);
	}

	/** Parameters panel state of a build, once the owning view has loaded it */
	public parameterState(build: JenkinsBuild): BuildParametersState | undefined {
		return this.parameterStates.get(build.url);
	}

	/** Full name of the build's job, from its URL (…/job/Build/job/app/job/main/12/) */
	public jobOf(build: JenkinsBuild): string {
		return fullNameFromUrl(build.url);
	}

	private expand(build: JenkinsBuild, tab: string): void {
		this.activeTabs[build.url] = tab;
		this.expandedBuilds.add(build.url);
	}

	public toggleExpanded(build: JenkinsBuild): void {
		if (this.expandedBuilds.has(build.url)) {
			this.expandedBuilds.delete(build.url);
		} else {
			this.expand(build, isWaitingForInput(build) ? "parameters" : "details");
		}
	}

	public isExpanded(build: JenkinsBuild): boolean {
		return this.expandedBuilds.has(build.url);
	}

	public cancel(build: JenkinsBuild): void {
		this.$emit("cancel", build);
	}

	/** Harder stop of a build that didn't react to cancel */
	public forceStop(build: JenkinsBuild, mode: "terminate" | "kill"): void {
		this.$emit("forceStop", build, mode);
	}

	public deleteBuild(build: JenkinsBuild): void {
		this.$emit("delete", build);
	}

	public cancelQueued(item: JenkinsQueuedItem): void {
		this.$emit("cancelQueued", item);
	}

	/** The build's console panel appeared: stream its log */
	public consoleShown(build: JenkinsBuild): void {
		this.$emit("consoleShown", build);
	}

	/** The build's console panel went away: stop streaming its log */
	public consoleHidden(build: JenkinsBuild): void {
		this.$emit("consoleHidden", build);
	}

	/** Load the logs of the flow nodes on screen (windowed blocks only need their ends) */
	public loadFlowNodes(build: JenkinsBuild, windowed: string[][], full: string[], minLines: number): void {
		this.$emit("loadFlowNodes", build, windowed, full, minLines);
	}

	/** The build's parameters panel appeared: load and poll its state */
	public parametersShown(build: JenkinsBuild): void {
		this.$emit("parametersShown", build);
	}

	/** The build's parameters panel went away: stop loading and polling its state */
	public parametersHidden(build: JenkinsBuild): void {
		this.$emit("parametersHidden", build);
	}

	public updateInputValues(build: JenkinsBuild, inputId: string, values: JenkinsParameterValues): void {
		this.$emit("updateInputValues", build, inputId, values);
	}

	public submitInput(build: JenkinsBuild, input: JenkinsPendingInput): void {
		this.$emit("submitInput", build, input);
	}

	public abortInput(build: JenkinsBuild, input: JenkinsPendingInput): void {
		this.$emit("abortInput", build, input);
	}
}

export default toNative(BranchDetails);
