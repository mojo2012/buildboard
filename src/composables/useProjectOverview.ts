import type { JenkinsBranchSummary } from "#app/types/api/JenkinsBranchSummary.ts";
import type { JenkinsItemBase } from "#app/types/api/JenkinsItemBase.ts";
import type { JenkinsScanStatus } from "#app/types/api/JenkinsScanStatus.ts";
import { watchJobActivity } from "#app/composables/useActivity.ts";
import { notifyActivityChanged } from "#app/composables/useActivitySignal.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { usePolling } from "#app/composables/usePolling.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { computed, ref, watch, type Ref } from "vue";
import type { ProjectOverviewMessage } from "#app/types/composables/ProjectOverviewMessage.ts";

const SCAN_POLL_MS = 3000;
const BUILD_POLL_MS = 5000;
/** Time Jenkins needs to queue a started build or scan before polling makes sense */
const START_DELAY_MS = 1500;

/**
 * State and actions of a multibranch project overview: its branches and the
 * branch indexing (scan), kept current by polling and by activity elsewhere.
 * Wired up by ProjectView, which passes the state to the generic
 * ProjectOverview as props and calls the actions from its events. Loading
 * starts once the project is known (and again if it is reloaded); other
 * project types have no overview and load nothing.
 */
export function useProjectOverview(project: Ref<JenkinsItemBase | null>) {
	const jenkins = useJenkinsApi();

	const branches = ref<JenkinsBranchSummary[]>([]);
	const scan = ref<JenkinsScanStatus | null>(null);
	const isLoading = ref(true);
	const isRefreshing = ref(false);
	const error = ref<string | null>(null);
	const message = ref<ProjectOverviewMessage | null>(null);
	const startingBranch = ref<string | null>(null);
	/** Something was just started, so the next refresh is due soon */
	let startedSomething = false;

	/** The multibranch project of the overview, if the view shows one */
	const multibranchProject = () => (project.value?.type === "multibranch" ? project.value : null);

	/** Most recently built branches first; branches without builds at the end */
	const sortedBranches = computed(() =>
		[...branches.value].sort((a, b) => (b.lastBuild?.timestamp ?? 0) - (a.lastBuild?.timestamp ?? 0)),
	);

	// Ignores responses overtaken by a later request (e.g. a refresh while a poll is running)
	let branchRequestId = 0;
	let scanRequestId = 0;

	async function loadBranches() {
		const current = multibranchProject();
		if (!current) return;
		const id = ++branchRequestId;
		try {
			const result = await jenkins.getBranches(current.fullName);
			if (id !== branchRequestId) return;
			branches.value = result;
			error.value = null;
		} catch (err) {
			if (id === branchRequestId) error.value = errorMessage(err);
		}
	}

	async function loadScanStatus() {
		const current = multibranchProject();
		if (!current) return;
		const id = ++scanRequestId;
		const wasRunning = scan.value?.running ?? false;
		try {
			const result = await jenkins.getScanStatus(current.fullName);
			if (id !== scanRequestId) return;
			scan.value = result;
		} catch {
			// The scan status is informative only
			if (id !== scanRequestId) return;
		}
		// A finished scan may have added or removed branches
		if (wasRunning && !scan.value?.running) branchPolling.refresh();
	}

	// Keep status and durations of running builds current
	const branchPolling = usePolling(loadBranches, () => {
		if (!multibranchProject()) return null;
		if (startedSomething) {
			startedSomething = false;
			return START_DELAY_MS;
		}
		return branches.value.some((b) => b.lastBuild?.building) ? BUILD_POLL_MS : null;
	});

	const scanPolling = usePolling(loadScanStatus, () =>
		multibranchProject() && scan.value?.running ? SCAN_POLL_MS : null,
	);

	// Builds of the branches and scans of the project started or finished elsewhere
	watchJobActivity(
		(name) => {
			const current = multibranchProject();
			return !!current && (name === current.fullName || name.startsWith(current.fullName + "/"));
		},
		() => {
			branchPolling.refresh();
			scanPolling.refresh();
		},
	);

	async function refresh() {
		const current = project.value;
		isRefreshing.value = true;
		await Promise.all([branchPolling.refresh(), scanPolling.refresh()]);
		if (project.value === current) isRefreshing.value = false;
	}

	async function startScan() {
		const current = multibranchProject();
		if (!current) return;
		message.value = null;
		try {
			await jenkins.scanMultibranchProject(current.fullName);
			if (project.value === current) {
				// Shown as running right away; its log is read once Jenkins started it
				scan.value = { ...scan.value, running: true };
				scanPolling.schedule();
			}
			notifyActivityChanged();
		} catch (err) {
			if (project.value === current) {
				message.value = { type: "error", text: `Failed to start scan: ${errorMessage(err)}` };
			}
		}
	}

	/** Starts a branch build without parameters; parameterized branches are opened by the view instead */
	async function startBranchBuild(branch: JenkinsBranchSummary) {
		const current = project.value;
		startingBranch.value = branch.name;
		message.value = null;
		try {
			await jenkins.startBuild(branch.fullName);
			notifyActivityChanged();
			if (project.value === current) {
				message.value = { type: "success", text: `Build of ${branch.displayName} scheduled.` };
				startedSomething = true;
				branchPolling.schedule();
			}
		} catch (err) {
			if (project.value === current) {
				message.value = { type: "error", text: `Failed to start build: ${errorMessage(err)}` };
			}
		} finally {
			if (project.value === current) startingBranch.value = null;
		}
	}

	// The overview appears once the project is loaded: load like it did on mount,
	// and start over if the project is reloaded (a fresh item object)
	watch(
		project,
		(current) => {
			branchRequestId++;
			scanRequestId++;
			branches.value = [];
			scan.value = null;
			error.value = null;
			message.value = null;
			startingBranch.value = null;
			startedSomething = false;
			isRefreshing.value = false;
			isLoading.value = current?.type === "multibranch";
			if (!isLoading.value) return;
			void (async () => {
				await refresh();
				if (project.value === current) isLoading.value = false;
			})();
		},
		{ immediate: true },
	);

	return {
		branches: sortedBranches,
		scan,
		isLoading,
		isRefreshing,
		error,
		message,
		startingBranch,
		refresh,
		startScan,
		startBranchBuild,
	};
}
