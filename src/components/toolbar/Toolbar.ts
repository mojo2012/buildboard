import type { ToolbarAction } from "#app/types/components/ToolbarAction.ts";
import ToolbarButton from "#app/components/toolbar/ToolbarButton.vue";
import ToolbarIconSvg from "#app/components/toolbar/ToolbarIconSvg.vue";
import { useDismiss } from "#app/composables/useDismiss.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { computed, nextTick, watch } from "vue";
import { Component, Prop, Ref, toNative } from "vue-facing-decorator";

/**
 * Row of buttons that never wraps: what doesn't fit moves, from the right, into a "more" menu.
 * Actions with `end` sit at the right end. The widths come from a hidden copy of all buttons,
 * so they are known even for the buttons that are in the menu.
 */
@Component({
	components: { ToolbarButton, ToolbarIconSvg },
})
class Toolbar extends AbstractComponent {
	@Prop({ type: Array, required: true })
	public actions!: ToolbarAction[];

	@Ref("root")
	private rootElement?: HTMLElement;

	@Ref("measureRow")
	private measureRowElement?: HTMLElement;

	@Ref("menu")
	private menuElement?: HTMLElement;

	public visibleCount = Infinity;

	/* The "more" menu */
	public isMenuOpen = false;

	private observer?: ResizeObserver;

	/** In visual order: start actions, then end actions; hidden from the end of this list */
	public get ordered(): ToolbarAction[] {
		return [...this.actions.filter((a) => !a.end), ...this.actions.filter((a) => a.end)];
	}

	public get visible(): ToolbarAction[] {
		return this.ordered.slice(0, this.visibleCount);
	}

	public get overflow(): ToolbarAction[] {
		return this.ordered.slice(this.visibleCount);
	}

	public get visibleStart(): ToolbarAction[] {
		return this.visible.filter((a) => !a.end);
	}

	public get visibleEnd(): ToolbarAction[] {
		return this.visible.filter((a) => a.end);
	}

	public override async created(): Promise<void> {
		useDismiss(
			computed(() => this.menuElement ?? null),
			() => this.isMenuOpen,
			() => (this.isMenuOpen = false),
		);

		// Labels change (e.g. "Scanning..."), so do the widths
		watch(
			() => this.actions.map((a) => `${a.id}:${a.label}`).join("|"),
			() => nextTick(() => this.layout()),
		);

		// Closes when it gets empty (the toolbar got wider)
		watch(
			() => this.overflow.length,
			(length) => {
				if (length === 0) this.isMenuOpen = false;
			},
		);
	}

	public override async mounted(): Promise<void> {
		this.observer = new ResizeObserver(() => this.layout());
		this.observer.observe(this.rootElement!);
		this.layout();
	}

	public override async unmounted(): Promise<void> {
		this.observer?.disconnect();
	}

	private layout(): void {
		if (!this.rootElement || !this.measureRowElement) return;

		const available = this.rootElement.clientWidth;
		const gap = parseFloat(getComputedStyle(this.rootElement).columnGap) || 0;
		const elements = [...this.measureRowElement.children] as HTMLElement[];
		// The last element of the copy is the "more" button
		const moreWidth = elements[elements.length - 1].offsetWidth;
		const widths = elements.slice(0, -1).map((element) => element.offsetWidth);

		let count = widths.length;
		const widthOf = (n: number) =>
			widths.slice(0, n).reduce((sum, width) => sum + width, 0) + gap * Math.max(0, n - 1) + (n < widths.length ? gap + moreWidth : 0);
		while (count > 0 && widthOf(count) > available) count--;
		this.visibleCount = count;
	}

	public runFromMenu(action: ToolbarAction): void {
		this.isMenuOpen = false;
		action.onClick?.();
	}
}

export default toNative(Toolbar);
