import type { JenkinsQueuedItem } from "#app/types/api/JenkinsQueuedItem.ts";
import type { JenkinsRunningItem } from "#app/types/api/JenkinsRunningItem.ts";
import { useDismiss } from "#app/composables/useDismiss.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { formatDuration } from "#app/utils/format.ts";
import { computed, watch } from "vue";
import { Component, Prop, Ref, toNative } from "vue-facing-decorator";

/**
 * Header menu showing what Jenkins is doing right now:
 * running builds, multibranch/organization scans and the build queue.
 * Generic: the shell polls the activity and passes it in (now ticks every
 * second while the menu is open); opening an item is an event.
 */
@Component({
	emits: ["open", "open-change"],
})
class ActivityMenu extends AbstractComponent {
	@Prop({ type: Array, required: true })
	public running!: JenkinsRunningItem[];

	@Prop({ type: Array, required: true })
	public queued!: JenkinsQueuedItem[];

	@Prop({ type: Boolean, required: true })
	public isLoaded!: boolean;

	@Prop({ type: [String, null], required: true })
	public error!: string | null;

	@Prop({ type: Number, required: true })
	public now!: number;

	public isOpen = false;

	@Ref("menu")
	private menuElement?: HTMLElement;

	// Used by the template
	public readonly formatDuration = formatDuration;

	public get activeCount(): number {
		return this.running.length + this.queued.length;
	}

	public override async created(): Promise<void> {
		watch(
			() => this.isOpen,
			(open) => this.$emit("open-change", open),
		);

		useDismiss(
			computed(() => this.menuElement ?? null),
			() => this.isOpen,
			() => this.close(),
		);
	}

	public toggle(): void {
		this.isOpen = !this.isOpen;
	}

	private close(): void {
		this.isOpen = false;
	}

	public elapsed(since?: number): string {
		return since ? formatDuration(Math.max(0, this.now - since)) : "";
	}

	/** Progress in percent from Jenkins, or estimated from the duration of previous builds */
	public progressOf(item: JenkinsRunningItem): number | null {
		if (item.progress >= 0) return item.progress;
		if (item.timestamp && item.estimatedDuration && item.estimatedDuration > 0) {
			return Math.min(99, Math.round(((this.now - item.timestamp) / item.estimatedDuration) * 100));
		}
		return null;
	}

	public open(item: JenkinsRunningItem | JenkinsQueuedItem, kind: "build" | "scan"): void {
		this.close();
		this.$emit("open", item, kind);
	}

	public consoleUrl(item: JenkinsRunningItem): string {
		return item.url + "console";
	}
}

export default toNative(ActivityMenu);
