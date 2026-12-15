import type { JenkinsJob, JenkinsScanStatus } from "#app/api/JenkinsApi.ts";
import { notifyActivityChanged } from "#app/composables/useActivitySignal.ts";
import { findItem } from "#app/composables/useItemTree.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { usePolling } from "#app/composables/usePolling.ts";
import { decodeName } from "#app/utils/itemNames.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { computed, ref, type Ref } from "vue";

const POLL_MS = 2000;
/** After this, the check is given up (e.g. the scan waits in the queue) */
const TIMEOUT_MS = 3 * 60_000;

export type ChangeCheckOutcome =
	| { kind: "build-scheduled" | "changed-not-built" | "unchanged" | "finished" }
	| { kind: "failed" | "timeout"; detail?: string };

/**
 * "Check for changes" for a branch of a multibranch project. Jenkins only checks a whole
 * project for new commits, so the project's scan (branch indexing) is started and its log
 * tells what was found for the branch.
 *
 * job: the branch (null until it is loaded); onDone: called with what the scan found for it.
 */
export function useChangeCheck(job: Ref<JenkinsJob | null>, onDone: (outcome: ChangeCheckOutcome) => void) {
	const jenkins = useJenkinsApi();

	/** The multibranch project of the branch; undefined for other jobs (no check possible) */
	const project = computed(() => {
		if (!job.value) return undefined;
		const parent = findItem(job.value.fullName.split("/").slice(0, -1).join("/"));
		return parent?.type === "multibranch" ? parent : undefined;
	});

	const isChecking = ref(false);
	/** Start of the scan before ours: our scan is the one that started later */
	let previousScanStart: number | undefined;
	let deadline = 0;

	const polling = usePolling(poll, () => (isChecking.value ? POLL_MS : null));

	async function check() {
		const projectFullName = project.value?.fullName;
		if (!projectFullName || isChecking.value) return;
		isChecking.value = true;

		try {
			previousScanStart = (await jenkins.getScanStatus(projectFullName)).startedAt;
			await jenkins.scanMultibranchProject(projectFullName);
			notifyActivityChanged();
			deadline = Date.now() + TIMEOUT_MS;
			polling.schedule();
		} catch (err) {
			finish({ kind: "failed", detail: errorMessage(err) });
		}
	}

	async function poll() {
		const projectFullName = project.value?.fullName;
		if (!isChecking.value || !projectFullName) return;

		let status: JenkinsScanStatus;
		try {
			status = await jenkins.getScanStatus(projectFullName);
		} catch {
			// Tried again with the next poll (until the deadline)
			if (Date.now() > deadline) finish({ kind: "timeout" });
			return;
		}

		const ourScanFinished = !status.running && status.startedAt !== undefined && status.startedAt !== previousScanStart;
		if (!ourScanFinished) {
			if (Date.now() > deadline) finish({ kind: "timeout" });
			return;
		}

		if (status.result && status.result !== "SUCCESS") {
			finish({ kind: "failed", detail: status.result });
			return;
		}

		// The log names branches by their decoded name ("feature/x")
		const branch = job.value ? status.branches?.[decodeName(job.value.name)] : undefined;
		if (branch?.buildScheduled) finish({ kind: "build-scheduled" });
		else if (branch?.changed) finish({ kind: "changed-not-built" });
		else if (branch) finish({ kind: "unchanged" });
		else finish({ kind: "finished" });
	}

	function finish(outcome: ChangeCheckOutcome) {
		isChecking.value = false;
		onDone(outcome);
	}

	return { project, isChecking, check };
}
