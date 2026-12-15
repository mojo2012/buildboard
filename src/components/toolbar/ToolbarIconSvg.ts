import type { ToolbarIcon } from "#app/types/components/ToolbarIcon.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { Component, Prop, toNative } from "vue-facing-decorator";

/** Icons of toolbar actions */
@Component({})
class ToolbarIconSvg extends AbstractComponent {
	@Prop({ type: String, required: true })
	public icon!: ToolbarIcon;

	@Prop({ type: Boolean })
	public spinning?: boolean;
}

export default toNative(ToolbarIconSvg);
