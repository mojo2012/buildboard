import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";
import type { JenkinsParameterValues } from "#app/types/api/JenkinsParameterValues.ts";
import type { JenkinsPendingInput } from "#app/types/api/JenkinsPendingInput.ts";
import type { BuildAction } from "#app/types/utils/BuildAction.ts";
import BranchDetails from "#app/components/BranchDetails.vue";
import Spinner from "#app/components/Spinner.vue";
import { watchJobActivity } from "#app/composables/useActivity.ts";
import { STOPPING_REFRESH_MS, useBuildActions } from "#app/composables/useBuildActions.ts";
import { useBuildConsole } from "#app/composables/useBuildConsole.ts";
import { useBuildParameters } from "#app/composables/useBuildParameters.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { usePolling } from "#app/composables/usePolling.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { markRaw, toRef } from "vue";
import { Component, toNative } from "vue-facing-decorator";

/** While builds run: status and duration; otherwise new builds started elsewhere */
const RUNNING_REFRESH_MS = 4000;
const IDLE_REFRESH_MS = 15_000;

/** Start page: the newest builds of all projects and folders */
@Component({
	components: { BranchDetails, Spinner },
})
class HomeView extends AbstractComponent {
	public readonly PAGE_SIZE = 25;
	public readonly MAX_BUILDS = 200;

	public builds: JenkinsBuild[] = [];
	public limit = this.PAGE_SIZE;
	public isLoading = true;
	public isLoadingMore = false;
	public loadError: string | null = null;

	private jenkins!: ReturnType<typeof useJenkinsApi>;
	// Cancel, force stop and delete, as on the job pages
	private buildActions!: ReturnType<typeof useBuildActions>;
	private polling!: ReturnType<typeof usePolling>;
	// Parameters panels of the builds: loaded/polled only while a panel is shown;
	// BranchDetails passes the state through to the generic BuildParameters
	private buildParameters!: ReturnType<typeof useBuildParameters>;
	// Console panels of the builds: streamed only while a panel is shown;
	// BranchDetails passes the state through to the generic BuildConsoleOutput
	private buildConsole!: ReturnType<typeof useBuildConsole>;

	// Ignores responses of outdated requests (e.g. an auto refresh overtaken by "Show more")
	private requestId = 0;

	public get pendingActions() {
		return this.buildActions.pendingActions;
	}

	public get actionError() {
		return this.buildActions.actionError.value;
	}

	public get parameterStates() {
		return this.buildParameters.parameterStates;
	}

	public get consoleStates() {
		return this.buildConsole.consoleStates;
	}

	public override async created(): Promise<void> {
		this.jenkins = markRaw(useJenkinsApi());

		this.buildActions = markRaw(useBuildActions(() => this.loadBuilds()));

		this.polling = markRaw(
			usePolling(
				() => this.loadBuilds(),
				() =>
					this.buildActions.isStopping()
						? STOPPING_REFRESH_MS
						: this.builds.some((b) => b.building)
							? RUNNING_REFRESH_MS
							: IDLE_REFRESH_MS,
				{ immediate: true },
			),
		);

		this.buildParameters = markRaw(
			useBuildParameters({ builds: toRef(this as HomeView, "builds"), onInputHandled: () => this.polling.refresh() }),
		);

		this.buildConsole = markRaw(useBuildConsole());

		// Builds started or finished anywhere: refresh right away instead of at the next idle refresh
		watchJobActivity(
			() => true,
			() => {
				if (!this.isLoading) this.polling.refresh();
			},
		);
	}

	private async loadBuilds(): Promise<void> {
		const id = ++this.requestId;
		try {
			const result = await this.jenkins.getRecentBuilds(this.limit);
			if (id !== this.requestId) return;
			this.builds = result;
			this.buildActions.syncWithBuilds(result);
			this.loadError = null;
		} catch (err) {
			if (id === this.requestId) this.loadError = errorMessage(err);
		} finally {
			if (id === this.requestId) this.isLoading = false;
		}
	}

	public async showMore(): Promise<void> {
		this.limit = Math.min(this.limit + this.PAGE_SIZE, this.MAX_BUILDS);
		this.isLoadingMore = true;
		await this.polling.refresh();
		this.isLoadingMore = false;
	}

	public runBuildAction(build: JenkinsBuild, action: BuildAction): Promise<void> {
		return this.buildActions.runBuildAction(build, action);
	}

	public showParameters(build: JenkinsBuild): void {
		this.buildParameters.showParameters(build);
	}

	public hideParameters(build: JenkinsBuild): void {
		this.buildParameters.hideParameters(build);
	}

	public updateInputValues(build: JenkinsBuild, inputId: string, values: JenkinsParameterValues): void {
		this.buildParameters.updateInputValues(build, inputId, values);
	}

	public submitInput(build: JenkinsBuild, input: JenkinsPendingInput): void {
		this.buildParameters.submitInput(build, input);
	}

	public abortInput(build: JenkinsBuild, input: JenkinsPendingInput): void {
		this.buildParameters.abortInput(build, input);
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
}

export default toNative(HomeView);
