import type { JenkinsParameterValues } from "#app/types/api/JenkinsParameterValues.ts";
import type { JenkinsPendingInput } from "#app/types/api/JenkinsPendingInput.ts";
import ParameterForm from "#app/components/params/ParameterForm.vue";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import type { BuildParameterValue } from "#app/types/composables/BuildParameterValue.ts";
import { Component, Prop, toNative } from "vue-facing-decorator";

/**
 * Parameters of a build: pending input steps (editable while the build waits for input)
 * and the values the build was started with (read-only).
 * Generic: the owning view loads the state (useBuildParameters) and passes it in;
 * shown/hidden tell it to start/stop loading and polling, editing, submitting
 * and aborting an input are events.
 */
@Component({
	components: { ParameterForm },
	emits: ["shown", "hidden", "updateInputValues", "submitInput", "abortInput"],
})
class BuildParameters extends AbstractComponent {
	/** Jenkins page where a pending input can be answered, if it can't be shown here */
	@Prop({ type: String, required: true })
	public jenkinsInputUrl!: string;

	@Prop({ type: [String, null], required: true })
	public error!: string | null;

	@Prop({ type: Boolean, required: true })
	public isLoaded!: boolean;

	@Prop({ type: Array, required: true })
	public pendingInputs!: JenkinsPendingInput[];

	@Prop({ type: Object, required: true })
	public inputValues!: Record<string, JenkinsParameterValues>;

	@Prop({ type: [String, null], required: true })
	public busyInputId!: string | null;

	@Prop({ type: Boolean, required: true })
	public showInputFallback!: boolean;

	@Prop({ type: Array, required: true })
	public buildParameters!: BuildParameterValue[];

	@Prop({ type: Boolean, required: true })
	public usedInputSteps!: boolean;

	@Prop({ type: [String, null], required: true })
	public description!: string | null;

	public override async mounted(): Promise<void> {
		this.$emit("shown");
	}

	public override async unmounted(): Promise<void> {
		this.$emit("hidden");
	}

	public updateInputValues(inputId: string, values: JenkinsParameterValues): void {
		this.$emit("updateInputValues", inputId, values);
	}

	public submitInput(input: JenkinsPendingInput): void {
		this.$emit("submitInput", input);
	}

	public abortInput(input: JenkinsPendingInput): void {
		this.$emit("abortInput", input);
	}

	public confirmAbort(input: JenkinsPendingInput): void {
		if (window.confirm("Abort this input? This aborts the build.")) this.abortInput(input);
	}

	public formatValue(param: BuildParameterValue): string {
		if (param._class.includes("Password")) return "••••••";
		if (typeof param.value === "boolean") return param.value ? "Yes" : "No";
		if (param.value === undefined || param.value === null || param.value === "") return "—";
		return String(param.value);
	}
}

export default toNative(BuildParameters);
