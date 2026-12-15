import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";
import type { JenkinsBuildAction } from "#app/types/api/JenkinsBuildAction.ts";
import type { JenkinsBuildDetails } from "#app/types/api/JenkinsBuildDetails.ts";
import type { JenkinsChangeSetItem } from "#app/types/api/JenkinsChangeSetItem.ts";
import { useBuildDetails } from "#app/composables/useBuildDetails.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import type { GitRepositoryLinks } from "#app/types/utils/GitRepositoryLinks.ts";
import { buildDuration } from "#app/utils/builds.ts";
import { formatDateTime, formatDuration } from "#app/utils/format.ts";
import { gitRepositoryLinks, plainBranchName, repositoryName } from "#app/utils/gitLinks.ts";
import { decodeName, fullNameFromUrl } from "#app/utils/itemNames.ts";
import { markRaw } from "vue";
import { Component, Prop, toNative } from "vue-facing-decorator";

interface ScmRevision {
	remoteUrl: string;
	branch: string;
	sha1: string;
	/** Web links (Bitbucket, GitHub, GitLab); null for unknown hosts */
	links: GitRepositoryLinks | null;
}

interface ChangeGroup {
	/** Revision of the repository the commits belong to, if it could be determined */
	revision?: ScmRevision;
	items: JenkinsChangeSetItem[];
}

/** General information about a build: status, timing, cause, revisions, changes, artifacts */
@Component({})
class BuildInfo extends AbstractComponent {
	@Prop({ type: Object, required: true })
	public build!: JenkinsBuild;

	private buildDetails!: ReturnType<typeof useBuildDetails>;

	// Used by the template
	public readonly formatDateTime = formatDateTime;
	public readonly formatDuration = formatDuration;
	public readonly repositoryName = repositoryName;

	public get details(): JenkinsBuildDetails | null {
		return this.buildDetails.details.value;
	}

	public get error(): string | null {
		return this.buildDetails.error.value;
	}

	public override async created(): Promise<void> {
		this.buildDetails = markRaw(useBuildDetails(this.build));
	}

	private findActions(className: string): JenkinsBuildAction[] {
		return (this.details?.actions ?? []).filter((a) => a?._class === className);
	}

	public get causes() {
		return this.findActions("hudson.model.CauseAction").flatMap((a) => a.causes ?? []);
	}

	public get queueTime(): number | undefined {
		return this.findActions("jenkins.metrics.impl.TimeInQueueAction")[0]?.waitingDurationMillis;
	}

	// A pipeline usually has several BuildData entries (the repo itself plus shared libraries)
	public get revisions(): ScmRevision[] {
		return this.findActions("hudson.plugins.git.util.BuildData")
			.map((a) => {
				const remoteUrl: string = a.remoteUrls?.[0] ?? "";
				return {
					remoteUrl,
					branch: plainBranchName(a.lastBuiltRevision?.branch?.[0]?.name ?? ""),
					sha1: a.lastBuiltRevision?.SHA1 ?? "",
					links: gitRepositoryLinks(remoteUrl),
				};
			})
			.filter((r) => r.sha1);
	}

	/** Branch of the build's job: ".../job/feature%252Fx/12/" -> "feature/x" */
	private jobBranch(): string {
		return decodeName(fullNameFromUrl(this.build.url).split("/").pop() ?? "");
	}

	/**
	 * Commits per repository. Jenkins doesn't say which repository a change set belongs to,
	 * but its newest commit is the revision that was checked out, so it matches one of the
	 * revisions above (the project's repository or e.g. a shared library).
	 */
	public get changeGroups(): ChangeGroup[] {
		const sets = (this.details?.changeSets ?? []).filter((cs) => cs.items?.length);

		return sets.map((cs) => {
			const commits = new Set(cs.items.map((item) => item.commitId));
			const revision =
				this.revisions.find((rev) => commits.has(rev.sha1)) ??
				// Fallback for a single change set: the repository checked out for the job's branch
				(sets.length === 1 ? this.revisions.find((rev) => rev.branch === this.jobBranch()) : undefined);

			return { revision, items: cs.items };
		});
	}

	public get hasChanges(): boolean {
		return this.changeGroups.length > 0;
	}

	public get duration(): string {
		return this.details ? buildDuration(this.details) : "";
	}
}

export default toNative(BuildInfo);
