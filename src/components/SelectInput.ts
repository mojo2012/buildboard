import type { SelectOption } from "#app/types/config/SelectOption.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { Component, Prop, Ref, toNative, VModel } from "vue-facing-decorator";

/**
 * The one dropdown component: a select, or with `editable` an autocomplete
 * text input. Options are strings or { value, label } pairs.
 */
@Component({})
class SelectInput extends AbstractComponent {
	@Prop({ type: String })
	public id?: string;

	@Prop({ type: String })
	public placeholder?: string;

	@Prop({ type: Array, required: true })
	public options!: (string | SelectOption)[];

	@Prop({ type: Boolean })
	public editable?: boolean;

	@Prop({ type: Boolean })
	public disabled?: boolean;

	@Prop({ type: Boolean })
	public loading?: boolean;

	@VModel({ type: String, required: true })
	public model!: string;

	public open = false;
	public showAll = false;

	@Ref("root")
	private rootElement?: HTMLElement;

	private suppressFocusOpen = false;

	public get normalized(): SelectOption[] {
		return this.options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
	}

	public get selectedLabel(): string {
		return this.normalized.find((o) => o.value === this.model)?.label ?? this.model;
	}

	public get matches(): SelectOption[] {
		if (!this.editable || this.showAll) return this.normalized;
		const query = this.model.trim().toLowerCase();
		return this.normalized.filter((o) => !query || o.label.toLowerCase().includes(query) || o.value.toLowerCase().includes(query));
	}

	public override async mounted(): Promise<void> {
		document.addEventListener("click", this.onDocumentClick);
	}

	public override async beforeUnmount(): Promise<void> {
		document.removeEventListener("click", this.onDocumentClick);
	}

	public toggleFromChevron(): void {
		this.showAll = true;
		this.open = !this.open;
		this.suppressFocusOpen = true;
		this.rootElement?.querySelector<HTMLElement>("input, .select-button")?.focus();
		this.suppressFocusOpen = false;
	}

	public onInput(event: Event): void {
		this.model = (event.target as HTMLInputElement).value;
		this.open = true;
		this.showAll = false;
	}

	public onFocus(): void {
		if (!this.suppressFocusOpen) this.open = true;
	}

	public pick(value: string): void {
		this.model = value;
		this.open = false;
	}

	private onDocumentClick(event: MouseEvent): void {
		if (!this.rootElement?.contains(event.target as Node)) this.open = false;
	}
}

export default toNative(SelectInput);
