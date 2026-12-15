import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";
import type { JenkinsBuildDetails } from "#app/types/api/JenkinsBuildDetails.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { onScopeDispose, ref, type Ref } from "vue";

const REFRESH_INTERVAL_MS = 3000;

interface Entry {
	details: Ref<JenkinsBuildDetails | null>;
	error: Ref<string | null>;
	refresh: () => Promise<void>;
	stop: () => void;
	users: number;
}

/** One entry per build URL, shared by all components showing that build */
const entries = new Map<string, Entry>();

function createEntry(build: JenkinsBuild): Entry {
	const jenkins = useJenkinsApi();
	const details = ref<JenkinsBuildDetails | null>(null);
	const error = ref<string | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let stopped = false;

	async function refresh() {
		clearTimeout(timer);
		try {
			details.value = await jenkins.getBuildDetails(build);
			error.value = null;
		} catch (err) {
			error.value = errorMessage(err);
		}
		// Keep refreshing while the build runs (status, duration, inputs)
		if (!stopped && details.value?.building) timer = setTimeout(refresh, REFRESH_INTERVAL_MS);
	}

	refresh();

	return {
		details,
		error,
		refresh,
		stop: () => {
			stopped = true;
			clearTimeout(timer);
		},
		users: 0,
	};
}

/**
 * Details of a build (causes, revisions, changes, parameters, ...), refreshed while it runs.
 * Components showing the same build (e.g. the Details and Parameters tabs) share one
 * request and one refresh loop.
 */
export function useBuildDetails(build: JenkinsBuild): Pick<Entry, "details" | "error" | "refresh"> {
	let entry = entries.get(build.url);
	if (!entry) {
		entry = createEntry(build);
		entries.set(build.url, entry);
	}
	entry.users++;

	const current = entry;
	onScopeDispose(() => {
		if (--current.users === 0) {
			current.stop();
			entries.delete(build.url);
		}
	});

	return { details: entry.details, error: entry.error, refresh: entry.refresh };
}
