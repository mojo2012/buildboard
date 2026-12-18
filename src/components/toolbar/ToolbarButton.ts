import type { ToolbarAction } from "#app/types/components/ToolbarAction.ts";
import ToolbarIconSvg from "#app/components/toolbar/ToolbarIconSvg.vue";
import { useDismiss } from "#app/composables/useDismiss.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { computed } from "vue";
import { Component, Prop, Ref, toNative } from "vue-facing-decorator";

/** One action of a Toolbar as button (or as link styled as button, for href; dropdown for menu) */
@Component({
	components: { ToolbarIconSvg },
})
class ToolbarButton extends AbstractComponent {
	@Prop({ type: Object, required: true })
	public action!: ToolbarAction;

	@Ref("root")
	private rootElement?: HTMLElement;

	public isMenuOpen = false;

	public override async created(): Promise<void> {
		useDismiss(
			computed(() => this.rootElement ?? null),
			() => this.isMenuOpen,
			() => (this.isMenuOpen = false),
		);
	}
}

export default toNative(ToolbarButton);
