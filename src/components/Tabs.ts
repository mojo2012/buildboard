import type { TabDefinition } from "#app/types/components/TabDefinition.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { watch } from "vue";
import { Component, Prop, toNative, VModel } from "vue-facing-decorator";

@Component({})
class Tabs extends AbstractComponent {
	@Prop({ type: Array, required: true })
	public tabs!: TabDefinition[];

	/** Active tab id; defaults to the first tab */
	@VModel({ type: String, default: "" })
	public activeTab!: string;

	// Tabs are mounted lazily on first activation and then kept alive (v-show),
	// so their state (e.g. a running log stream) survives switching tabs.
	public visitedTabs = new Set<string>();

	public override async created(): Promise<void> {
		if (!this.activeTab && this.tabs.length > 0) {
			this.activeTab = this.tabs[0].id;
		}
		this.visitedTabs = new Set<string>([this.activeTab]);

		watch(
			() => this.activeTab,
			(id) => this.visitedTabs.add(id),
		);
	}
}

export default toNative(Tabs);
