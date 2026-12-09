import { onScopeDispose } from "vue";

export interface Polling {
	/** Runs now and continues polling from there */
	refresh: () => Promise<void>;
	/** (Re)schedules the next run without running now, e.g. after the interval changed */
	schedule: () => void;
	stop: () => void;
}

/**
 * Calls fn repeatedly as long as interval() returns a delay in ms (null: don't poll for now).
 * The next run is scheduled after the previous one finished, so runs never overlap.
 * Runs are skipped while the browser tab is hidden and caught up when it is shown again.
 * Polling stops when the calling component (effect scope) is disposed.
 *
 * fn handles its own errors; a failing run doesn't stop polling.
 */
export function usePolling(
	fn: () => unknown,
	interval: () => number | null,
	options: { immediate?: boolean } = {}
): Polling {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let stopped = false;
	let missedWhileHidden = false;

	async function refresh(): Promise<void> {
		clearTimeout(timer);
		if (stopped) return;

		try {
			await fn();
		} catch (error) {
			console.error("Polling failed", error);
		}
		schedule();
	}

	function schedule() {
		clearTimeout(timer);
		const delay = stopped ? null : interval();
		if (delay === null) return;

		timer = setTimeout(() => {
			if (document.hidden) missedWhileHidden = true;
			else refresh();
		}, delay);
	}

	function onVisibilityChange() {
		if (!document.hidden && missedWhileHidden) {
			missedWhileHidden = false;
			refresh();
		}
	}

	function stop() {
		stopped = true;
		clearTimeout(timer);
		document.removeEventListener("visibilitychange", onVisibilityChange);
	}

	document.addEventListener("visibilitychange", onVisibilityChange);
	onScopeDispose(stop);

	if (options.immediate) refresh();
	else schedule();

	return { refresh, schedule, stop };
}
