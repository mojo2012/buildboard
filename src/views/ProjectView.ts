import type { JenkinsBranchSummary } from "#app/types/api/JenkinsBranchSummary.ts";
import type { JenkinsItemBase } from "#app/types/api/JenkinsItemBase.ts";
import type { TabDefinition } from "#app/types/components/TabDefinition.ts";
import BreadCrumbs from "#app/components/BreadCrumbs.vue";
import ConfigForm from "#app/components/config/ConfigForm.vue";
import XmlEditor from "#app/components/config/XmlEditor.vue";
import ProjectOverview from "#app/components/ProjectOverview.vue";
import Spinner from "#app/components/Spinner.vue";
import Tabs from "#app/components/Tabs.vue";
import ToolbarButton from "#app/components/toolbar/ToolbarButton.vue";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { useProjectOverview } from "#app/composables/useProjectOverview.ts";
import { useRepositorySuggestions } from "#app/composables/useRepositorySuggestions.ts";
import { getConfigSchema } from "#app/config/index.ts";
import { parseConfigXml, repositoryUrlsFromConfig, serializeConfigXml } from "#app/config/xml.ts";
import { itemRoute } from "#app/routing/itemRoutes.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import type { GitRepository } from "#app/types/utils/GitRepository.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { repositoryName, repositoryWebUrl } from "#app/utils/gitLinks.ts";
import { markRaw, toRef, watch } from "vue";
import { Component, Prop, toNative } from "vue-facing-decorator";
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter, type Router } from "vue-router";

/** Page of a project (multibranch): overview and configuration */
@Component({
	components: { BreadCrumbs, ConfigForm, ProjectOverview, Spinner, Tabs, ToolbarButton, XmlEditor },
})
class ProjectView extends AbstractComponent {
	@Prop({ type: String, required: true })
	public fullName!: string;

	public item: JenkinsItemBase | null = null;

	/** Config as currently edited (shared by the form and the XML tab) */
	public xml = "";

	public isLoading = true;
	public isSaving = false;
	public loadError: string | null = null;
	public saveError: string | null = null;
	public hasConflict = false;
	public savedMessage = false;

	public credentialSuggestions: { value: string; label: string }[] = [];

	public mainTab = "";

	private jenkins!: ReturnType<typeof useJenkinsApi>;
	private router!: Router;
	/** Branches and scan of a multibranch project, shown by the generic ProjectOverview */
	private overview!: ReturnType<typeof useProjectOverview>;
	/** Repository/server suggestions, shared and cached (see useRepositorySuggestions) */
	private suggestions!: ReturnType<typeof useRepositorySuggestions>;

	/** Config exactly as last returned by Jenkins, used to detect concurrent changes */
	public serverXml = "";
	/** serverXml normalized by the browser's serializer, used to detect local changes */
	private originalXml = "";

	public get overviewBranches() {
		return this.overview.branches.value;
	}

	public get overviewScan() {
		return this.overview.scan.value;
	}

	public get isOverviewLoading() {
		return this.overview.isLoading.value;
	}

	public get isOverviewRefreshing() {
		return this.overview.isRefreshing.value;
	}

	public get overviewError() {
		return this.overview.error.value;
	}

	public get overviewMessage() {
		return this.overview.message.value;
	}

	public get overviewStartingBranch() {
		return this.overview.startingBranch.value;
	}

	/** Git repositories linked in the saved config, for "Open Git repository" */
	public get gitRepositories(): GitRepository[] {
		const repositories: GitRepository[] = [];
		for (const remoteUrl of repositoryUrlsFromConfig(this.serverXml)) {
			const url = repositoryWebUrl(remoteUrl);
			if (url && !repositories.some((repository) => repository.url === url)) {
				repositories.push({ label: repositoryName(remoteUrl), url });
			}
		}
		// Same repository name on several hosts: show the host to tell them apart
		for (const repository of repositories) {
			if (repositories.filter((other) => other.label === repository.label).length > 1) {
				repository.label = `${repository.label} (${new URL(repository.url).host})`;
			}
		}
		return repositories;
	}

	public get schema() {
		return this.item ? getConfigSchema(this.item.type) : undefined;
	}

	public get repositorySuggestions() {
		return this.suggestions.suggestions.value;
	}

	public get serverSuggestions() {
		return this.suggestions.servers.value;
	}

	public get isDirty(): boolean {
		return this.xml !== this.originalXml;
	}

	public get mainTabs(): TabDefinition[] {
		return [
			...(this.item?.type === "multibranch" ? [{ id: "overview", label: "Overview" }] : []),
			// Marks unsaved changes, so they aren't forgotten while looking at the overview
			...(this.schema
				? [{ id: "configuration", label: this.isDirty ? "Configuration •" : "Configuration" }]
				: []),
			{ id: "xml", label: this.isDirty ? "Configuration (XML) •" : "Configuration (XML)" },
		];
	}

	public get isXmlValid(): boolean {
		try {
			parseConfigXml(this.xml);
			return true;
		} catch {
			return false;
		}
	}

	public override async created(): Promise<void> {
		this.jenkins = markRaw(useJenkinsApi());
		this.router = markRaw(useRouter());

		this.overview = markRaw(useProjectOverview(toRef(this as ProjectView, "item")));
		this.suggestions = markRaw(useRepositorySuggestions());

		onBeforeRouteLeave(() => this.confirmLeave());
		onBeforeRouteUpdate(() => this.confirmLeave());

		watch(
			() => this.xml,
			() => {
				this.savedMessage = false;
			},
		);
	}

	public override async mounted(): Promise<void> {
		window.addEventListener("beforeunload", this.onBeforeUnload);
		void this.load();
		void this.loadCredentialSuggestions();
	}

	public override async beforeUnmount(): Promise<void> {
		window.removeEventListener("beforeunload", this.onBeforeUnload);
	}

	/** Builds without parameters start right away; otherwise the branch page with its start form opens */
	public buildBranch(branch: JenkinsBranchSummary): void {
		if (branch.hasParameters) {
			this.router.push(itemRoute(branch.fullName, { start: "1" }));
			return;
		}
		void this.overview.startBranchBuild(branch);
	}

	public openBranch(branch: JenkinsBranchSummary): void {
		this.router.push(itemRoute(branch.fullName));
	}

	public openScanLog(): void {
		if (this.item) window.open(this.item.url + "indexing/console", "_blank", "noopener");
	}

	public startOverviewScan(): Promise<void> {
		return this.overview.startScan();
	}

	public refreshOverview(): Promise<void> {
		return this.overview.refresh();
	}

	private async loadCredentialSuggestions(): Promise<void> {
		try {
			const credentials = await this.jenkins.getCredentials();
			this.credentialSuggestions = credentials.map((c) => ({ value: c.id, label: c.displayName }));
		} catch {
			/* suggestions are best effort */
		}
	}

	public async load(): Promise<void> {
		this.isLoading = true;
		this.loadError = null;
		this.saveError = null;
		this.hasConflict = false;
		this.savedMessage = false;

		try {
			this.mainTab = "";
			const [info, config] = await Promise.all([
				this.jenkins.getItemInfo(this.fullName),
				this.jenkins.getItemConfig(this.fullName),
			]);
			this.item = info;
			this.applyServerXml(config);
		} catch (err) {
			this.loadError = errorMessage(err);
		} finally {
			this.isLoading = false;
		}
	}

	/**
	 * The browser serializes some constructs differently (e.g. <a></a> as <a/>), which is
	 * semantically identical. Normalizing up front makes "changed" mean actually changed.
	 */
	private applyServerXml(raw: string): void {
		this.serverXml = raw;
		try {
			this.originalXml = serializeConfigXml(parseConfigXml(raw));
		} catch {
			this.originalXml = raw;
		}
		this.xml = this.originalXml;
	}

	public async save(): Promise<void> {
		if (!this.item || !this.isDirty || !this.isXmlValid) return;

		this.isSaving = true;
		this.saveError = null;
		this.savedMessage = false;

		try {
			// Don't overwrite changes someone else made in the meantime
			const current = await this.jenkins.getItemConfig(this.fullName);
			if (current !== this.serverXml) {
				this.hasConflict = true;
				return;
			}

			await this.jenkins.updateItemConfig(this.fullName, this.xml);

			// Reload what Jenkins actually stored (it may normalize the XML)
			this.applyServerXml(await this.jenkins.getItemConfig(this.fullName));
			this.savedMessage = true;
		} catch (err) {
			this.saveError = errorMessage(err);
		} finally {
			this.isSaving = false;
		}
	}

	public discard(): void {
		this.xml = this.originalXml;
		this.saveError = null;
	}

	private confirmLeave(): boolean {
		return !this.isDirty || window.confirm("You have unsaved changes. Discard them?");
	}

	private onBeforeUnload(event: BeforeUnloadEvent): void {
		if (this.isDirty) event.preventDefault();
	}
}

export default toNative(ProjectView);
