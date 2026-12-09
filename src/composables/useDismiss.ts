import { onMounted, onUnmounted, type Ref } from "vue";

/**
 * Closes a popup (dropdown menu, ...) on a click outside of it or on Escape.
 * element: the popup including the button that opens it (clicks on it don't count as outside).
 */
export function useDismiss(element: Readonly<Ref<HTMLElement | null>>, isOpen: () => boolean, close: () => void): void {
	function onPointerDown(event: PointerEvent) {
		if (isOpen() && !element.value?.contains(event.target as Node)) close();
	}

	function onKeyDown(event: KeyboardEvent) {
		if (event.key === "Escape" && isOpen()) close();
	}

	onMounted(() => {
		document.addEventListener("pointerdown", onPointerDown);
		document.addEventListener("keydown", onKeyDown);
	});

	onUnmounted(() => {
		document.removeEventListener("pointerdown", onPointerDown);
		document.removeEventListener("keydown", onKeyDown);
	});
}
