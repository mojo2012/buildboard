import type { JenkinsBranchSummary } from "#app/types/api/JenkinsBranchSummary.ts";
import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";
import type { JenkinsScanStatus } from "#app/types/api/JenkinsScanStatus.ts";
import BranchStatusIcon from "#app/components/BranchStatusIcon.vue";
import ResultBadge from "#app/components/ResultBadge.vue";
import Spinner from "#app/components/Spinner.vue";
import Toolbar from "#app/components/toolbar/Toolbar.vue";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import type { ToolbarAction } from "#app/types/components/ToolbarAction.ts";
import type { GitRepository } from "#app/types/utils/GitRepository.ts";
import type { ProjectOverviewMessage } from "#app/types/composables/ProjectOverviewMessage.ts";
import { buildDuration, isWaitingForInput, startedBy } from "#app/utils/builds.ts";
import { formatDateTime, formatRelativeTime } from "#app/utils/format.ts";
import { Component, Prop, toNative } from "vue-facing-decorator";

/**
 * Overview of a multibranch project: actions (scan) and all branches with their last build.
 * Generic: ProjectView loads the state (useProjectOverview) and passes it in;
 * clicks are events.
 */
@Component({
	components: { BranchStatusIcon, ResultBadge, Spinner, Toolbar },
	emits: ["scan", "refresh", "openScanLog", "openBranch", "buildBranch"],
})
class ProjectOverview extends AbstractComponent {
	/** Jenkins URL of the project ("Open in Jenkins") */
	@Prop({ type: String, required: true })
	public projectUrl!: string;

	/** Git repositories linked from the project (empty: no button) */
	@Prop({ type: Array, required: true })
	public gitRepositories!: GitRepository[];

	/** Jenkins URL of the branch indexing log */
	@Prop({ type: String, required: true })
	public scanLogUrl!: string;

	/** Branches, most recently built first */
	@Prop({ type: Array, required: true })
	public branches!: JenkinsBranchSummary[];

	@Prop({ type: [Object, null], required: true })
	public scan!: JenkinsScanStatus | null;

	@Prop({ type: Boolean, required: true })
	public isLoading!: boolean;

	@Prop({ type: Boolean, required: true })
	public isRefreshing!: boolean;

	@Prop({ type: [String, null], required: true })
	public error!: string | null;

	@Prop({ type: [Object, null], required: true })
	public message!: ProjectOverviewMessage | null;

	/** Name of the branch whose build is being started, if any */
	@Prop({ type: [String, null], required: true })
	public startingBranch!: string | null;

	// Used by the template
	public readonly buildDuration = buildDuration;
	public readonly formatDateTime = formatDateTime;
	public readonly formatRelativeTime = formatRelativeTime;
	public readonly isWaitingForInput = isWaitingForInput;
	public readonly startedBy = startedBy;

	public get actions(): ToolbarAction[] {
		return [
			{
				id: "scan",
				label: this.scan?.running ? "Scanning..." : "Scan Multibranch Pipeline",
				icon: "refresh",
				primary: true,
				busy: this.scan?.running,
				disabled: this.scan?.running,
				onClick: () => this.$emit("scan"),
			},
			{ id: "refresh", label: "Refresh", disabled: this.isRefreshing, onClick: () => this.$emit("refresh") },
			...this.gitRepositoryActions,
			{ id: "jenkins", label: "Open in Jenkins", href: this.projectUrl, end: true },
		];
	}

	/** One repository: direct link; several: dropdown to choose; none: no button */
	private get gitRepositoryActions(): ToolbarAction[] {
		if (!this.gitRepositories.length) return [];
		if (this.gitRepositories.length === 1) {
			const repository = this.gitRepositories[0];
			return [{ id: "git-repository", label: "Open Git repository", href: repository.url, title: repository.url, end: true }];
		}
		return [{
			id: "git-repository",
			label: "Open Git repository",
			end: true,
			menu: this.gitRepositories.map((repository) => ({
				id: repository.url,
				label: repository.label,
				href: repository.url,
				title: repository.url,
			})),
		}];
	}

	/** Result of the last scan as a build result for the badge */
	public get scanResult(): JenkinsBuild["result"] | null {
		return (this.scan?.result as JenkinsBuild["result"]) ?? null;
	}

	/** The last scan is listed above the branches (as long as there is one) */
	public get showScanRow(): boolean {
		return !!(this.scan?.running || this.scan?.startedAt);
	}
}

export default toNative(ProjectOverview);
