import type { JenkinsParameterDefinition } from "#app/types/api/JenkinsParameterDefinition.ts";
import type { JenkinsParameterValues } from "#app/types/api/JenkinsParameterValues.ts";
import ParameterForm from "#app/components/params/ParameterForm.vue";
import Toolbar from "#app/components/toolbar/Toolbar.vue";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import type { ToolbarAction } from "#app/types/components/ToolbarAction.ts";
import type { BranchToolbarMessage } from "#app/types/composables/BranchToolbarMessage.ts";
import { Component, Prop, toNative, VModel } from "vue-facing-decorator";

/**
 * Toolbar of a branch/job page: build (with parameters), refresh, check for
 * changes and the link to Jenkins, plus the parameter form and messages.
 * Generic: BranchView loads the state and passes it in;
 * clicks and submitting the form are events.
 */
@Component({
	components: { ParameterForm, Toolbar },
	emits: ["build", "refresh", "checkForChanges", "start", "cancelStart"],
})
class BranchToolbar extends AbstractComponent {
	@Prop({ type: Boolean, required: true })
	public buildable!: boolean;

	@Prop({ type: String, required: true })
	public jobUrl!: string;

	@Prop({ type: Array, required: true })
	public parameters!: JenkinsParameterDefinition[];

	@Prop({ type: Boolean, required: true })
	public parametersLoaded!: boolean;

	@Prop({ type: Boolean, required: true })
	public showStartForm!: boolean;

	@Prop({ type: Boolean, required: true })
	public isStarting!: boolean;

	@Prop({ type: [Object, null], required: true })
	public message!: BranchToolbarMessage | null;

	@Prop({ type: Boolean, required: true })
	public canCheckForChanges!: boolean;

	@Prop({ type: Boolean, required: true })
	public isCheckingForChanges!: boolean;

	@Prop({ type: Boolean })
	public isRefreshing?: boolean;

	/** The parameter values of the start form (v-model:values) */
	@VModel({ name: "values", type: Object, required: true })
	public valuesModel!: JenkinsParameterValues;

	public get actions(): ToolbarAction[] {
		return [
			{
				id: "build",
				label: this.parameters.length ? "Build with parameters" : "Build now",
				icon: "play",
				primary: true,
				disabled: this.isStarting || !this.buildable || !this.parametersLoaded,
				title: this.buildable ? undefined : "This job is disabled",
				onClick: () => this.build(),
			},
			{ id: "refresh", label: "Refresh", disabled: this.isRefreshing, onClick: () => this.refresh() },
			...(this.canCheckForChanges
				? [
						{
							id: "check",
							label: this.isCheckingForChanges ? "Checking..." : "Check for changes",
							icon: "refresh" as const,
							busy: this.isCheckingForChanges,
							disabled: this.isCheckingForChanges,
							title: "Checks the repository for new commits and builds the branch if there are any (scans the whole project)",
							onClick: () => this.checkForChanges(),
						},
					]
				: []),
			{ id: "jenkins", label: "Open in Jenkins", href: this.jobUrl, end: true },
		];
	}

	public build(): void {
		this.$emit("build");
	}

	public refresh(): void {
		this.$emit("refresh");
	}

	public checkForChanges(): void {
		this.$emit("checkForChanges");
	}

	public start(): void {
		this.$emit("start");
	}

	public cancelStart(): void {
		this.$emit("cancelStart");
	}
}

export default toNative(BranchToolbar);
