import type { ConfigField } from "#app/types/config/ConfigField.ts";
import type { ConfigSchema } from "#app/types/config/ConfigSchema.ts";
import type { ConfigSection } from "#app/types/config/ConfigSection.ts";
import type { SelectOption } from "#app/types/config/SelectOption.ts";
import SelectInput from "#app/components/SelectInput.vue";
import { modifyConfigXml, parseConfigXml } from "#app/config/xml.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { Component, Prop, toNative, VModel } from "vue-facing-decorator";

@Component({
	components: { SelectInput },
})
class ConfigForm extends AbstractComponent {
	@Prop({ type: Object, required: true })
	public schema!: ConfigSchema;

	/** Autocomplete suggestions by key, supplied by the view */
	@Prop({ type: Object })
	public suggestions?: Record<string, (string | SelectOption)[]>;

	// The config.xml is the single source of truth: fields read from it and write back into it
	@VModel({ type: String, required: true })
	public xml!: string;

	public get parsed(): { root: Element | null; error: string | null } {
		try {
			return { root: parseConfigXml(this.xml).doc.documentElement, error: null };
		} catch (err) {
			return { root: null, error: errorMessage(err) };
		}
	}

	public get visibleSections(): ConfigSection[] {
		const root = this.parsed.root;
		if (!root) return [];

		return this.schema.sections
			.filter((section) => section.isAvailable?.(root) ?? true)
			.map((section) => ({
				...section,
				fields: section.fields.filter((field) => field.isAvailable?.(root) ?? true),
			}))
			.filter((section) => section.fields.length > 0);
	}

	public valueOf(field: ConfigField): unknown {
		return field.read(this.parsed.root!);
	}

	public stringValueOf(field: ConfigField): string {
		return this.valueOf(field) as string;
	}

	public booleanValueOf(field: ConfigField): boolean {
		return this.valueOf(field) as boolean;
	}

	public onCheckboxChange(field: ConfigField, event: Event): void {
		this.update(field, (event.target as HTMLInputElement).checked);
	}

	public onTextInput(field: ConfigField, event: Event): void {
		this.update(field, (event.target as HTMLInputElement).value);
	}

	public onTextareaInput(field: ConfigField, event: Event): void {
		this.update(field, (event.target as HTMLTextAreaElement).value);
	}

	public update(field: ConfigField, value: unknown): void {
		this.xml = modifyConfigXml(this.xml, (root) => (field.write as (root: Element, value: unknown) => void)(root, value));
	}

	public optionsOf(field: ConfigField & { type: "select" }): SelectOption[] {
		return typeof field.options === "function" ? field.options(this.parsed.root!) : field.options;
	}

	public onNumberInput(field: ConfigField, event: Event): void {
		const raw = (event.target as HTMLInputElement).value;
		this.update(field, raw === "" ? null : Number(raw));
	}
}

export default toNative(ConfigForm);
