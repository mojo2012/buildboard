import { onUnmounted } from "vue";

/**
 * Tiny app-wide signal: "something was started or changed in Jenkins".
 * Actions like starting a build or a scan emit it, so the activity menu in the
 * header refreshes right away instead of waiting for its next poll.
 */
const listeners = new Set<() => void>();

export function notifyActivityChanged(): void {
	listeners.forEach((listener) => listener());
}

/** Registers a listener for the lifetime of the calling component */
export function onActivityChanged(listener: () => void): void {
	listeners.add(listener);
	onUnmounted(() => listeners.delete(listener));
}
