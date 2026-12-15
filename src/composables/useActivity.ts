import type { JenkinsQueuedItem } from "#app/types/api/JenkinsQueuedItem.ts";
import type { JenkinsRunningItem } from "#app/types/api/JenkinsRunningItem.ts";
import { computed, ref, watch } from "vue";

/**
 * What Jenkins is doing right now (running builds and scans, the queue), shared app-wide.
 * The app shell polls it all the time (useActivityPolling); views use it to notice builds of their
 * jobs that were started or finished elsewhere (SCM trigger, scan, other users), so they don't
 * have to poll while nothing of theirs runs.
 */
const running = ref<JenkinsRunningItem[]>([]);
const queued = ref<JenkinsQueuedItem[]>([]);
const isLoaded = ref(false);

export const activity = {
	running: computed(() => running.value),
	queued: computed(() => queued.value),
	isLoaded: computed(() => isLoaded.value),
};

/** Stores the latest poll result (called by useActivityPolling) */
export function setActivity(next: { running: JenkinsRunningItem[]; queued: JenkinsQueuedItem[] }): void {
	running.value = next.running;
	queued.value = next.queued;
	isLoaded.value = true;
}

/**
 * Calls onChange when something of the matching jobs starts, finishes, enters or leaves the
 * queue. Stops with the calling component.
 */
export function watchJobActivity(matches: (jobFullName: string) => boolean, onChange: () => void): void {
	const fingerprint = computed(() =>
		[
			...running.value.filter((item) => matches(item.jobFullName)).map((item) => `run:${item.url}`),
			...queued.value.filter((item) => matches(item.jobFullName)).map((item) => `queue:${item.id}`),
		]
			.sort()
			.join("\n")
	);

	watch(fingerprint, onChange);
}
