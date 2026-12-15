import type { JenkinsParameterDefinition } from "#app/types/api/JenkinsParameterDefinition.ts";
import type { JenkinsParameterValues } from "#app/types/api/JenkinsParameterValues.ts";
import SelectInput from "#app/components/SelectInput.vue";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { Component, Prop, toNative, VModel } from "vue-facing-decorator";

/** Form field for a Jenkins parameter type ("BooleanParameterDefinition", ...) */
function kind(param: JenkinsParameterDefinition): "boolean" | "choice" | "text" | "password" | "string" {
	if (param.type.startsWith("Boolean")) return "boolean";
	if (param.type.startsWith("Choice")) return "choice";
	if (param.type.startsWith("Text")) return "text";
	if (param.type.startsWith("Password")) return "password";
	return "string";
}

/** Initial form values from the parameter defaults */
export function defaultParameterValues(parameters: JenkinsParameterDefinition[]): JenkinsParameterValues {
	return Object.fromEntries(
		parameters.map((p) => {
			switch (kind(p)) {
				case "boolean":
					return [p.name, p.defaultValue === true || p.defaultValue === "true"];
				case "choice":
					return [p.name, String(p.defaultValue ?? p.choices?.[0] ?? "")];
				default:
					return [p.name, String(p.defaultValue ?? "")];
			}
		}),
	);
}

/**
 * Form for Jenkins parameter definitions. Used for build parameters (starting a build)
 * as well as for input steps of a running pipeline, since Jenkins uses the same
 * parameter types for both.
 */
@Component({
	components: { SelectInput },
})
class ParameterForm extends AbstractComponent {
	@Prop({ type: Array, required: true })
	public parameters!: JenkinsParameterDefinition[];

	@Prop({ type: Boolean })
	public disabled?: boolean;

	@VModel({ type: Object, required: true })
	public values!: JenkinsParameterValues;

	public set(name: string, value: string | boolean): void {
		this.values = { ...this.values, [name]: value };
	}

	public stringValueOf(param: JenkinsParameterDefinition): string {
		return this.values[param.name] as string;
	}

	public onCheckboxChange(param: JenkinsParameterDefinition, event: Event): void {
		this.set(param.name, (event.target as HTMLInputElement).checked);
	}

	public onTextInput(param: JenkinsParameterDefinition, event: Event): void {
		this.set(param.name, (event.target as HTMLInputElement).value);
	}

	public onTextareaInput(param: JenkinsParameterDefinition, event: Event): void {
		this.set(param.name, (event.target as HTMLTextAreaElement).value);
	}

	public kind(param: JenkinsParameterDefinition): ReturnType<typeof kind> {
		return kind(param);
	}
}

export default toNative(ParameterForm);
