import { publicUrl } from "#app/config/runtime.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { Component, Prop, toNative } from "vue-facing-decorator";

/** One row of the sidebar tree, shared by the explorer and the favorites section */
@Component({
	emits: ["toggle", "label"],
})
class TreeRow extends AbstractComponent {
	@Prop({ type: Boolean })
	public expandable?: boolean;

	@Prop({ type: Boolean })
	public expanded?: boolean;

	@Prop({ type: Boolean })
	public selected?: boolean;

	/** Placeholder in the toggle column, so icons line up with expandable siblings */
	@Prop({ type: Boolean })
	public spacer?: boolean;

	// Used by the template
	public readonly publicUrl = publicUrl;
}

export default toNative(TreeRow);
