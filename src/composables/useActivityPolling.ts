import type { JenkinsApi } from "#app/api/JenkinsApi.ts";
import { activity, setActivity } from "#app/composables/useActivity.ts";
import { onActivityChanged } from "#app/composables/useActivitySignal.ts";
import { usePolling } from "#app/composables/usePolling.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { computed, onUnmounted, ref, watch, type Ref } from "vue";

const ACTIVE_POLL_MS = 5000;
const IDLE_POLL_MS = 10000;
/** After something was started: quick refreshes, as Jenkins needs a moment to move it from the queue to an executor */
const AFTER_CHANGE_DELAYS_MS = [500, 2000];

/**
 * Polls what Jenkins is doing right now (running builds/scans, queue) into the
 * shared activity state. Wired up by the app shell: start() once the app starts
 * (after login in standalone mode); isOpen is the activity menu's open state,
 * which speeds up polling and drives the per-second clock for elapsed times.
 */
export function useActivityPolling(jenkins: () => JenkinsApi, isOpen: Ref<boolean>) {
	const error = ref<string | null>(null);
	const now = ref(Date.now());
	const started = ref(false);

	let clockTimer: ReturnType<typeof setInterval> | undefined;
	let quickRefreshes: number[] = [];

	const activeCount = computed(() => activity.running.value.length + activity.queued.value.length);

	async function refresh() {
		try {
			setActivity(await jenkins().getActivity());
			error.value = null;
		} catch (err) {
			error.value = errorMessage(err);
			if (!activity.isLoaded.value) setActivity({ running: [], queued: [] });
		}
	}

	// Poll faster while something happens or the user is looking
	const polling = usePolling(
		refresh,
		() => (!started.value ? null : quickRefreshes.shift() ?? (activeCount.value > 0 || isOpen.value ? ACTIVE_POLL_MS : IDLE_POLL_MS))
	);

	// Something was started from this app: refresh soon
	onActivityChanged(() => {
		if (!started.value) return;
		quickRefreshes = [...AFTER_CHANGE_DELAYS_MS];
		polling.schedule();
	});

	watch(isOpen, (open) => {
		if (open) {
			polling.refresh();
			now.value = Date.now();
			clockTimer = setInterval(() => (now.value = Date.now()), 1000);
		} else {
			clearInterval(clockTimer);
		}
	});

	onUnmounted(() => clearInterval(clockTimer));

	function start() {
		if (started.value) return;
		started.value = true;
		polling.refresh();
	}

	return {
		running: activity.running,
		queued: activity.queued,
		isLoaded: activity.isLoaded,
		error,
		now,
		start,
	};
}
