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
				// The turquoise of the icon's pipeline: buttons and highlights in it,
				// the dark blue stays the header's color
				primaryColor: "#14b8c4",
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
			const primary = branding.value.primaryColor ?? branding.value.headerBackground;
			setOrRemove(style, "--primary-color", primary);
			setOrRemove(style, "--header-text-color", branding.value.headerColor);
			// Text on the primary color (buttons, active step, ...): dark or light,
			// whichever contrasts better with it, so it stays readable on any theme
			setOrRemove(style, "--primary-text-color", primary ? contrastingTextColor(primary) : undefined);
		});
	}
	return readonly(branding);
}

function setOrRemove(style: CSSStyleDeclaration, property: string, value: string | undefined) {
	if (value) style.setProperty(property, value);
	else style.removeProperty(property);
}

/**
 * "#222" or "#fff", whichever has the better contrast on the given CSS color.
 * The color is normalized through a canvas, so any CSS color notation works.
 */
function contrastingTextColor(color: string): string | undefined {
	const canvas = document.createElement("canvas").getContext("2d");
	if (!canvas) return undefined;
	canvas.fillStyle = color;
	const match = canvas.fillStyle.match(/^#([0-9a-f]{6})$/i);
	if (!match) return undefined;
	const [r, g, b] = [0, 2, 4].map((i) => parseInt(match[1].slice(i, i + 2), 16) / 255);
	// Relative luminance (WCAG)
	const luminance = [r, g, b]
		.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
		.reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
	const contrastWithWhite = 1.05 / (luminance + 0.05);
	const contrastWithDark = (luminance + 0.05) / 0.016; // #222 has a luminance of about 0.016
	return contrastWithWhite > contrastWithDark ? "#fff" : "#222";
}
