import { useBranding } from "#app/composables/useBranding.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { markRaw } from "vue";
import { Component, toNative } from "vue-facing-decorator";
import { RouterLink } from "vue-router";

/** Logo, name and title of Jenkins as configured there (e.g. "eFriends" and "CI"); links to the start page */
@Component({
	components: { RouterLink },
})
class HeaderBrand extends AbstractComponent {
	private brandingState!: ReturnType<typeof useBranding>;

	public get branding() {
		return this.brandingState.value;
	}

	public override async created(): Promise<void> {
		this.brandingState = markRaw(useBranding());
	}
}

export default toNative(HeaderBrand);
