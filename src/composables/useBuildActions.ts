import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { isPipelineBuild, isStopAction } from "#app/utils/builds.ts";
import type { BuildAction } from "#app/types/utils/BuildAction.ts";
import type { PendingBuildAction } from "#app/types/utils/PendingBuildAction.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { onScopeDispose, reactive, ref } from "vue";

/** Refresh interval while a build is being stopped, so its end shows up soon */
export const STOPPING_REFRESH_MS = 1500;
/** A pipeline still running this long after a stop request is offered a harder stop */
const ESCALATION_DELAY_MS = 10_000;
const NEXT_STOP = { cancel: "terminate", terminate: "kill" } as const;

/**
 * Cancel (with harder stops for pipelines that don't react) and delete for a build list.
 * The build is marked right away (immediate feedback), repeated clicks are ignored, and a
 * stopped build stays marked until a reload shows it ended (see syncWithBuilds).
 *
 * reload: reloads the list after an action, which shows the new state.
 */
export function useBuildActions(reload: () => Promise<unknown>) {
	const jenkins = useJenkinsApi();

	/** Actions in progress, by build URL */
	const pendingActions = reactive(new Map<string, PendingBuildAction>());
	const actionError = ref<string | null>(null);
	const escalationTimers = new Set<ReturnType<typeof setTimeout>>();

	/** A build is being stopped: the list should refresh quickly (STOPPING_REFRESH_MS) */
	const isStopping = () => [...pendingActions.values()].some((pending) => isStopAction(pending.action));

	/** Call with freshly loaded builds: unmarks stopped builds that have ended */
	function syncWithBuilds(builds: JenkinsBuild[]) {
		for (const build of builds) {
			const pending = pendingActions.get(build.url);
			if (!build.building && pending && isStopAction(pending.action)) pendingActions.delete(build.url);
		}
	}

	async function runBuildAction(build: JenkinsBuild, action: BuildAction) {
		const previous = pendingActions.get(build.url);
		// Only the offered harder stop may follow a pending action
		if (previous && previous.escalation !== action) return;
		pendingActions.set(build.url, { action });
		actionError.value = null;

		try {
			if (action === "delete") await jenkins.deleteBuild(build);
			else await jenkins.cancelBuild(build, action === "cancel" ? undefined : action);

			if (action === "delete") pendingActions.delete(build.url);
			else offerHarderStop(build, action);
		} catch (err) {
			// Back to the state before (e.g. still cancelling, the harder stop still offered)
			if (previous) pendingActions.set(build.url, previous);
			else pendingActions.delete(build.url);
			actionError.value = `Failed to ${action} #${build.number}: ${errorMessage(err)}`;
		}
		await reload().catch(() => undefined);
	}

	/** Offers the next harder stop if a pipeline is still running after a while */
	function offerHarderStop(build: JenkinsBuild, action: Exclude<BuildAction, "delete">) {
		const next = action === "kill" ? undefined : NEXT_STOP[action];
		if (!next || !isPipelineBuild(build)) return;

		const timer = setTimeout(() => {
			escalationTimers.delete(timer);
			const pending = pendingActions.get(build.url);
			if (pending?.action === action) pending.escalation = next;
		}, ESCALATION_DELAY_MS);
		escalationTimers.add(timer);
	}

	onScopeDispose(() => escalationTimers.forEach(clearTimeout));

	return { pendingActions, actionError, isStopping, syncWithBuilds, runBuildAction };
}
