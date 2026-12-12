import { readStored, writeStored } from "#app/utils/storage.ts";
import { onMounted, onUnmounted, ref, watch } from "vue";

const STORAGE_KEY = "buildboard.sidebar";

export const SIDEBAR_DEFAULT_WIDTH = 300;
export const SIDEBAR_MIN_WIDTH = 200;
const SIDEBAR_MAX_WIDTH = 600;
/** The sidebar never takes more than this share of the window */
const SIDEBAR_MAX_SHARE = 0.6;
const KEYBOARD_STEP = 20;
/** At or below this window width the sidebar is a full-width overlay, hidden by default */
export const SIDEBAR_MOBILE_QUERY = "(max-width: 768px)";

interface StoredState {
	visible: boolean;
	width: number;
}

function loadState(): StoredState {
	const stored = readStored<StoredState>(STORAGE_KEY, { visible: true, width: SIDEBAR_DEFAULT_WIDTH });
	return {
		visible: stored.visible !== false,
		width: typeof stored.width === "number" ? stored.width : SIDEBAR_DEFAULT_WIDTH,
	};
}

function maxWidth(): number {
	return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, window.innerWidth * SIDEBAR_MAX_SHARE));
}

function clampWidth(width: number): number {
	return Math.round(Math.min(maxWidth(), Math.max(SIDEBAR_MIN_WIDTH, width)));
}

/**
 * State and behavior of the collapsible, resizable sidebar.
 * Visibility and width are remembered in localStorage.
 */
export function useSidebar() {
	const initial = loadState();
	const mobileQuery = window.matchMedia(SIDEBAR_MOBILE_QUERY);
	const isMobile = ref(mobileQuery.matches);
	// Mobile: hidden by default, whatever the desktop preference says
	const visible = ref(isMobile.value ? false : initial.visible);
	const width = ref(clampWidth(initial.width));
	const isResizing = ref(false);

	watch([visible, width], () => {
		// The mobile overlay state is not the desktop preference
		if (!isMobile.value) writeStored(STORAGE_KEY, { visible: visible.value, width: width.value });
	});

	const onMobileChange = (event: MediaQueryListEvent) => {
		isMobile.value = event.matches;
		visible.value = event.matches ? false : loadState().visible;
	};

	function toggle() {
		visible.value = !visible.value;
	}

	/** Pointer down on the resize handle: drag to resize */
	function startResize(event: PointerEvent) {
		if (event.button !== 0) return;
		event.preventDefault();

		const handle = event.currentTarget as HTMLElement;
		const startX = event.clientX;
		const startWidth = width.value;

		handle.setPointerCapture(event.pointerId);
		isResizing.value = true;

		const onMove = (e: PointerEvent) => {
			width.value = clampWidth(startWidth + e.clientX - startX);
		};
		const onUp = () => {
			isResizing.value = false;
			handle.removeEventListener("pointermove", onMove);
			handle.removeEventListener("pointerup", onUp);
			handle.removeEventListener("pointercancel", onUp);
		};

		handle.addEventListener("pointermove", onMove);
		handle.addEventListener("pointerup", onUp);
		handle.addEventListener("pointercancel", onUp);
	}

	/** Arrow keys on the focused handle resize as well */
	function onResizeKey(event: KeyboardEvent) {
		if (event.key === "ArrowLeft") width.value = clampWidth(width.value - KEYBOARD_STEP);
		else if (event.key === "ArrowRight") width.value = clampWidth(width.value + KEYBOARD_STEP);
		else return;
		event.preventDefault();
	}

	function resetWidth() {
		width.value = clampWidth(SIDEBAR_DEFAULT_WIDTH);
	}

	// Keep the width within bounds when the window gets smaller
	const onWindowResize = () => {
		width.value = clampWidth(width.value);
	};
	onMounted(() => {
		window.addEventListener("resize", onWindowResize);
		mobileQuery.addEventListener("change", onMobileChange);
	});
	onUnmounted(() => {
		window.removeEventListener("resize", onWindowResize);
		mobileQuery.removeEventListener("change", onMobileChange);
	});

	/** Mobile: navigating somewhere closes the overlay (expanding via chevron does not) */
	function closeOnMobile() {
		if (isMobile.value) visible.value = false;
	}

	return { visible, width, isMobile, isResizing, toggle, closeOnMobile, startResize, onResizeKey, resetWidth, maxWidth };
}
