import { itemRoute } from "#app/routing/itemRoutes.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { displaySegments } from "#app/utils/itemNames.ts";
import { Component, Prop, toNative } from "vue-facing-decorator";
import { RouterLink } from "vue-router";

@Component({
	components: { RouterLink },
})
class BreadCrumbs extends AbstractComponent {
	/** Jenkins full name of the current item, e.g. "Build/app/feature%2Fx" */
	@Prop({ type: String, required: true })
	public fullName!: string;

	@Prop({ type: String })
	public color?: string;

	// Used by the template
	public readonly itemRoute = itemRoute;

	/** One crumb per ancestor (and the item itself), each linking to its own item page */
	public get crumbs(): Array<{ label: string; fullName: string }> {
		const segments = this.fullName.split("/").filter(Boolean);
		const labels = displaySegments(this.fullName);
		return segments.map((_, i) => ({
			label: labels[i],
			fullName: segments.slice(0, i + 1).join("/"),
		}));
	}

	public get crumbColor(): string {
		return this.color || "#000000";
	}
}

export default toNative(BreadCrumbs);
