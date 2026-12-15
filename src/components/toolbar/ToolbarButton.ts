import type { ToolbarAction } from "#app/types/components/ToolbarAction.ts";
import ToolbarIconSvg from "#app/components/toolbar/ToolbarIconSvg.vue";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { Component, Prop, toNative } from "vue-facing-decorator";

/** One action of a Toolbar as button (or as link styled as button, for href) */
@Component({
	components: { ToolbarIconSvg },
})
class ToolbarButton extends AbstractComponent {
	@Prop({ type: Object, required: true })
	public action!: ToolbarAction;
}

export default toNative(ToolbarButton);
