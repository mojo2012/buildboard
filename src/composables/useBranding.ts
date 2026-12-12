import type { JenkinsBranding } from "#app/api/JenkinsApi.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { useStandaloneAuth } from "#app/composables/useStandaloneAuth.ts";
import { IS_STANDALONE, publicUrl } from "#app/config/runtime.ts";
import { readStored, writeStored } from "#app/utils/storage.ts";
import { readonly, ref, watchEffect } from "vue";

const STORAGE_KEY = "buildboard.branding";

const branding = ref<JenkinsBranding>(readStored(STORAGE_KEY, { name: "Jenkins" }));
let loaded = false;

/**
 * Jenkins' branding: logo, name and title, and the colors of its header theme, which the app
 * uses as its primary and header text color (the lighter and darker variants are derived from
 * them, see style.css). Shown from the last visit right away and updated in the background.
 */
export function useBranding() {
	if (!loaded) {
		loaded = true;
		if (IS_STANDALONE) {
			// Standalone, Buildboard shows itself instead of Jenkins: its own icon and colors
			// (from the icon), and the connected server next to the name
			const host = useStandaloneAuth().value?.host;
			branding.value = {
				name: "Buildboard",
				title: host ? new URL(host).host : undefined,
				logoUrl: publicUrl("favicon.svg"),
				headerBackground: "#1b1b6b",
				headerColor: "#fdf3dd",
			};
		} else {
		useJenkinsApi()
			.getBranding()
			.then((result) => {
				branding.value = result;
				writeStored(STORAGE_KEY, result);
			})
			// Not important enough for an error message: the last known (or default) branding stays
			.catch((err) => console.warn("Failed to load the Jenkins branding", err));
		}

		// Without theme colors, the app's own colors (style.css) apply
		watchEffect(() => {
			const style = document.documentElement.style;
			setOrRemove(style, "--primary-color", branding.value.headerBackground);
			setOrRemove(style, "--header-text-color", branding.value.headerColor);
		});
	}
	return readonly(branding);
}

function setOrRemove(style: CSSStyleDeclaration, property: string, value: string | undefined) {
	if (value) style.setProperty(property, value);
	else style.removeProperty(property);
}
