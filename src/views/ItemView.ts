import type { JenkinsItemType } from "#app/types/api/JenkinsItemType.ts";
import { pageKind } from "#app/api/itemTypes.ts";
import Spinner from "#app/components/Spinner.vue";
import { findItem } from "#app/composables/useItemTree.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { routeFullName } from "#app/routing/itemRoutes.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { errorMessage } from "#app/utils/errors.ts";
import BranchView from "#app/views/BranchView.vue";
import ProjectView from "#app/views/ProjectView.vue";
import { markRaw, watch } from "vue";
import { Component, toNative } from "vue-facing-decorator";
import { useRoute, type RouteLocationNormalizedLoaded } from "vue-router";

/**
 * Page for any Jenkins item, addressed by its path (/Deployment/airflow prod/release/dev-07).
 * Shows the build list for jobs and the project page for multibranch projects.
 */
@Component({
	components: { BranchView, ProjectView, Spinner },
})
class ItemView extends AbstractComponent {
	public type: JenkinsItemType | null = null;
	public itemUrl: string | null = null;
	public error: string | null = null;

	private route!: RouteLocationNormalizedLoaded;
	private jenkins!: ReturnType<typeof useJenkinsApi>;

	public get fullName(): string {
		return routeFullName(this.route);
	}

	public get kind(): "job" | "project" | null {
		return this.type ? pageKind(this.type) : null;
	}

	public override async created(): Promise<void> {
		this.route = useRoute();
		this.jenkins = markRaw(useJenkinsApi());

		watch(
			() => this.fullName,
			async (name) => {
				this.error = null;
				const known = findItem(name);

				if (known) {
					this.type = known.type;
					this.itemUrl = known.url;
					return;
				}

				// Not in the navigation tree (e.g. discovered after startup): ask Jenkins
				this.type = null;
				try {
					const info = await this.jenkins.getItemInfo(name);
					if (name === this.fullName) {
						this.type = info.type;
						this.itemUrl = info.url;
					}
				} catch (err) {
					this.error = errorMessage(err);
				}
			},
			{ immediate: true },
		);
	}
}

export default toNative(ItemView);
