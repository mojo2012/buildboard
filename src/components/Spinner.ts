import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { Component, Prop, toNative } from "vue-facing-decorator";

@Component({})
class Spinner extends AbstractComponent {
	/** px or CSS size string */
	@Prop({ type: [Number, String], default: 24 })
	public size!: number | string;

	/** CSS color */
	@Prop({ type: String, default: "currentColor" })
	public color!: string;

	/** border thickness in px */
	@Prop({ type: Number, default: 2 })
	public thickness!: number;

	@Prop({ type: String, default: "Loading..." })
	public ariaLabel!: string;

	public get spinnerStyle(): Record<string, string> {
		return {
			width: this.toPx(this.size),
			height: this.toPx(this.size),
			color: this.color,
			"--spinner-border-width": `${this.thickness}px`,
		};
	}

	private toPx(value: number | string): string {
		return typeof value === "number" ? `${value}px` : value;
	}
}

export default toNative(Spinner);
