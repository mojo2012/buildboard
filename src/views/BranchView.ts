import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";
import type { JenkinsJob } from "#app/types/api/JenkinsJob.ts";
import type { JenkinsParameterValues } from "#app/types/api/JenkinsParameterValues.ts";
import type { JenkinsPendingInput } from "#app/types/api/JenkinsPendingInput.ts";
import type { JenkinsQueuedItem } from "#app/types/api/JenkinsQueuedItem.ts";
import type { BuildAction } from "#app/types/utils/BuildAction.ts";
import BranchDetails from "#app/components/BranchDetails.vue";
import BranchToolbar from "#app/components/BranchToolbar.vue";
import BreadCrumbs from "#app/components/BreadCrumbs.vue";
import Pagination from "#app/components/Pagination.vue";
import Spinner from "#app/components/Spinner.vue";
import { watchJobActivity } from "#app/composables/useActivity.ts";
import { STOPPING_REFRESH_MS, useBuildActions } from "#app/composables/useBuildActions.ts";
import { useBranchToolbar } from "#app/composables/useBranchToolbar.ts";
import { useBuildConsole } from "#app/composables/useBuildConsole.ts";
import { useBuildParameters } from "#app/composables/useBuildParameters.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { usePolling } from "#app/composables/usePolling.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { markRaw, toRef, watch } from "vue";
import { Component, Prop, toNative } from "vue-facing-decorator";
import {
	useRoute,
	useRouter,
	type RouteLocationNormalizedLoaded,
	type Router,
} from "vue-router";

const DEFAULT_PAGE_SIZE = 20;

/*
 * Auto refresh: while a build is running (status, input required) or waiting in the queue, or a
 * newly started build hasn't shown up yet, the current page is reloaded periodically.
 */
const AUTO_REFRESH_MS = 4000;
const WAIT_FOR_STARTED_BUILD_MS = 60_000;

/** Build list of a job (pipeline, branch of a multibranch project, freestyle project, ...) */
@Component({
	components: { BranchDetails, BranchToolbar, BreadCrumbs, Pagination, Spinner },
})
class BranchView extends AbstractComponent {
	@Prop({ type: String, required: true })
	public fullName!: string;

	public isLoading = true;
	public isPageLoading = false;
	public loadError: string | null = null;
	public job: JenkinsJob | null = null;

	public builds: JenkinsBuild[] = [];
	/** Builds waiting in the queue; shown above the builds on the first page */
	public queuedBuilds: JenkinsQueuedItem[] = [];
	/** Queue ids of waiting builds being cancelled */
	public cancellingQueued = new Set<number>();
	public queueError: string | null = null;
	public totalBuilds = 0;
	public page = 1;
	public pageSize = DEFAULT_PAGE_SIZE;

	private jenkins!: ReturnType<typeof useJenkinsApi>;
	private route!: RouteLocationNormalizedLoaded;
	private router!: Router;
	// Cancel, force stop and delete
	private buildActions!: ReturnType<typeof useBuildActions>;
	// Parameters panels of the builds: loaded/polled only while a panel is shown;
	// BranchDetails passes the state through to the generic BuildParameters
	private buildParametersPanel!: ReturnType<typeof useBuildParameters>;
	// Console panels of the builds: streamed only while a panel is shown;
	// BranchDetails passes the state through to the generic BuildConsoleOutput
	private buildConsole!: ReturnType<typeof useBuildConsole>;
	private autoRefresh!: ReturnType<typeof usePolling>;
	// Toolbar state and actions (build, parameters, check for changes); the
	// toolbar itself is generic and only receives props and emits events
	private toolbar!: ReturnType<typeof useBranchToolbar>;

	// Ignores responses of outdated requests when pages are switched quickly
	private pageRequestId = 0;
	private waitForBuildUntil = 0;
	private totalBeforeStart = 0;

	public get pendingActions() {
		return this.buildActions.pendingActions;
	}

	public get actionError() {
		return this.buildActions.actionError.value;
	}

	public get parameterStates() {
		return this.buildParametersPanel.parameterStates;
	}

	public get consoleStates() {
		return this.buildConsole.consoleStates;
	}

	public get buildParameters() {
		return this.toolbar.parameters.value;
	}

	public get buildParametersLoaded() {
		return this.toolbar.parametersLoaded.value;
	}

	public get buildParameterValues(): JenkinsParameterValues {
		return this.toolbar.values.value;
	}

	public set buildParameterValues(values: JenkinsParameterValues) {
		this.toolbar.values.value = values;
	}

	public get showStartForm() {
		return this.toolbar.showStartForm.value;
	}

	public get isStarting() {
		return this.toolbar.isStarting.value;
	}

	public get toolbarMessage() {
		return this.toolbar.message.value;
	}

	public get canCheckForChanges() {
		return this.toolbar.canCheckForChanges.value;
	}

	public get isCheckingForChanges() {
		return this.toolbar.isCheckingForChanges.value;
	}

	public override async created(): Promise<void> {
		this.jenkins = markRaw(useJenkinsApi());
		this.route = useRoute();
		this.router = markRaw(useRouter());

		this.buildActions = markRaw(useBuildActions(() => this.loadBuilds({ silent: true })));

		this.buildParametersPanel = markRaw(
			useBuildParameters({
				builds: toRef(this as BranchView, "builds"),
				onInputHandled: () => this.loadBuilds({ silent: true }),
			}),
		);

		this.buildConsole = markRaw(useBuildConsole());

		this.autoRefresh = markRaw(
			usePolling(
				() => this.loadBuilds({ silent: true }),
				() => {
					if (this.buildActions.isStopping()) return STOPPING_REFRESH_MS;
					return this.builds.some((b) => b.building) ||
						this.queuedBuilds.length > 0 ||
						this.isWaitingForStartedBuild()
						? AUTO_REFRESH_MS
						: null;
				},
			),
		);

		// Builds started or finished elsewhere (SCM trigger, scan, other users), seen by the activity menu
		watchJobActivity(
			(name) => name === this.fullName,
			() => {
				if (!this.isLoading) this.autoRefresh.refresh();
			},
		);

		this.toolbar = markRaw(
			useBranchToolbar({
				job: toRef(this as BranchView, "job"),
				onBuildStarted: () => this.onBuildStarted(),
				// "?start=1" (e.g. from the branch list of a project) opens the start form
				// right away; once it is open, the parameter is dropped from the URL
				startFormRequested: !!this.route.query.start,
				onStartFormOpened: () =>
					this.router.replace({ query: { ...this.route.query, start: undefined } }),
			}),
		);

		watch([() => this.page, () => this.pageSize], () => {
			if (!this.isLoading) void this.loadBuilds();
		});
	}

	public override async mounted(): Promise<void> {
		await this.loadJob();
	}

	private isWaitingForStartedBuild(): boolean {
		return Date.now() < this.waitForBuildUntil && this.totalBuilds <= this.totalBeforeStart;
	}

	private async loadJob(): Promise<void> {
		this.isLoading = true;
		this.loadError = null;

		try {
			[this.job] = await Promise.all([this.jenkins.getJob(this.fullName), this.loadBuilds()]);
		} catch (err) {
			this.loadError = errorMessage(err);
		} finally {
			this.isLoading = false;
		}
	}

	public async loadBuilds(options: { silent?: boolean } = {}): Promise<void> {
		const requestId = ++this.pageRequestId;
		// Silent reloads (auto refresh) don't dim the list
		if (!options.silent) this.isPageLoading = true;

		try {
			// Counting all builds is expensive; the auto refresh only needs it to notice a new build
			const withTotal = !options.silent || this.isWaitingForStartedBuild();
			const [result, queued] = await Promise.all([
				this.jenkins.getBuildPage(this.fullName, this.page, this.pageSize, { withTotal }),
				// Waiting builds are newer than all others, so they belong on the first page
				this.page === 1 ? this.jenkins.getQueuedBuilds(this.fullName).catch(() => []) : [],
			]);
			if (requestId !== this.pageRequestId) return;

			this.builds = result.builds;
			this.queuedBuilds = queued;
			this.buildActions.syncWithBuilds(result.builds);
			if (result.total !== undefined) this.totalBuilds = result.total;
			this.autoRefresh.schedule();

			// The current page may no longer exist, e.g. after deleting the last build on it
			const lastPage = Math.max(1, Math.ceil(this.totalBuilds / this.pageSize));
			if (this.page > lastPage) this.page = lastPage;
		} finally {
			if (requestId === this.pageRequestId) this.isPageLoading = false;
		}
	}

	private onBuildStarted(): void {
		this.totalBeforeStart = this.totalBuilds;
		this.waitForBuildUntil = Date.now() + WAIT_FOR_STARTED_BUILD_MS;
		// The new build is the newest, so it appears on the first page
		if (this.page !== 1) this.page = 1;
		else this.autoRefresh.refresh();
	}

	public async cancelQueued(item: JenkinsQueuedItem): Promise<void> {
		this.cancellingQueued.add(item.id);
		this.queueError = null;

		try {
			await this.jenkins.cancelQueuedBuild(item);
			await this.loadBuilds({ silent: true });
		} catch (err) {
			this.queueError = `Failed to cancel the waiting build: ${errorMessage(err)}`;
		} finally {
			this.cancellingQueued.delete(item.id);
		}
	}

	public runBuildAction(build: JenkinsBuild, action: BuildAction): Promise<void> {
		return this.buildActions.runBuildAction(build, action);
	}

	public showParameters(build: JenkinsBuild): void {
		this.buildParametersPanel.showParameters(build);
	}

	public hideParameters(build: JenkinsBuild): void {
		this.buildParametersPanel.hideParameters(build);
	}

	public updateInputValues(build: JenkinsBuild, inputId: string, values: JenkinsParameterValues): void {
		this.buildParametersPanel.updateInputValues(build, inputId, values);
	}

	public submitInput(build: JenkinsBuild, input: JenkinsPendingInput): void {
		this.buildParametersPanel.submitInput(build, input);
	}

	public abortInput(build: JenkinsBuild, input: JenkinsPendingInput): void {
		this.buildParametersPanel.abortInput(build, input);
	}

	public showConsole(build: JenkinsBuild): void {
		this.buildConsole.showConsole(build);
	}

	public hideConsole(build: JenkinsBuild): void {
		this.buildConsole.hideConsole(build);
	}

	public loadFlowNodes(build: JenkinsBuild, windowed: string[][], full: string[], minLines: number): void {
		this.buildConsole.loadFlowNodes(build, windowed, full, minLines);
	}

	public onBuildClick(): void {
		this.toolbar.onBuildClick();
	}

	public checkForChanges(): void {
		this.toolbar.checkForChanges();
	}

	public startBuild(): Promise<void> {
		return this.toolbar.startBuild();
	}

	public cancelStart(): void {
		this.toolbar.cancelStart();
	}
}

export default toNative(BranchView);
