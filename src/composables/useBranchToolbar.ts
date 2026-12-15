import type { JenkinsJob } from "#app/types/api/JenkinsJob.ts";
import type { JenkinsParameterDefinition } from "#app/types/api/JenkinsParameterDefinition.ts";
import type { JenkinsParameterValues } from "#app/types/api/JenkinsParameterValues.ts";
import { defaultParameterValues } from "#app/components/params/ParameterForm.ts";
import { notifyActivityChanged } from "#app/composables/useActivitySignal.ts";
import { useChangeCheck } from "#app/composables/useChangeCheck.ts";
import type { ChangeCheckOutcome } from "#app/types/composables/ChangeCheckOutcome.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { computed, ref, watch, type Ref } from "vue";
import type { BranchToolbarMessage } from "#app/types/composables/BranchToolbarMessage.ts";

interface UseBranchToolbarOptions {
	/** The job of the branch view; null until it is loaded */
	job: Ref<JenkinsJob | null>;
	/** A build was started (or scheduled by the change check): the build list waits for it */
	onBuildStarted: () => void;
	/** Open the start form as soon as the parameter definitions are known (if the job has any) */
	startFormRequested: boolean;
	/** The requested start form was opened */
	onStartFormOpened: () => void;
}

/**
 * State and actions of the branch toolbar: starting a build (with parameters)
 * and checking a multibranch branch for new commits. Wired up by BranchView,
 * which passes the state to the generic BranchToolbar as props and calls the
 * actions from its events. The parameter definitions are loaded once the job
 * is known, like the toolbar did when it appeared.
 */
export function useBranchToolbar({ job, onBuildStarted, startFormRequested, onStartFormOpened }: UseBranchToolbarOptions) {
	const jenkins = useJenkinsApi();

	const parameters = ref<JenkinsParameterDefinition[]>([]);
	// Until the definitions are known it's unclear whether the start form is needed
	const parametersLoaded = ref(false);
	const values = ref<JenkinsParameterValues>({});
	const showStartForm = ref(false);
	const isStarting = ref(false);
	const message = ref<BranchToolbarMessage | null>(null);

	// The job the parameter definitions were loaded for; a requested start form opens only once
	let parametersFor: string | undefined;
	let startFormRequestPending = startFormRequested;

	watch(
		job,
		(current) => {
			if (!current || current.fullName === parametersFor) return;
			parametersFor = current.fullName;
			void loadParameters(current.fullName);
		},
		{ immediate: true },
	);

	async function loadParameters(fullName: string) {
		parameters.value = [];
		parametersLoaded.value = false;
		values.value = {};
		showStartForm.value = false;
		message.value = null;

		try {
			const definitions = await jenkins.getJobParameterDefinitions(fullName);
			if (parametersFor !== fullName) return;
			parameters.value = definitions;
		} catch {
			// Without definitions the job is started without parameters
			if (parametersFor !== fullName) return;
			parameters.value = [];
		}
		parametersLoaded.value = true;

		// Requested by the view (e.g. "?start=1" from the branch list of a project):
		// open the start form right away
		if (startFormRequestPending && parameters.value.length > 0) {
			values.value = defaultParameterValues(parameters.value);
			showStartForm.value = true;
			onStartFormOpened();
		}
		startFormRequestPending = false;
	}

	function onBuildClick() {
		message.value = null;

		if (parameters.value.length > 0) {
			values.value = defaultParameterValues(parameters.value);
			showStartForm.value = !showStartForm.value;
		} else {
			startBuild();
		}
	}

	// Branches of a multibranch project: check the repository for new commits (scan of the project)
	const changeCheck = useChangeCheck(job, onChangeCheckDone);
	const canCheckForChanges = computed(() => !!changeCheck.project.value);

	function checkForChanges() {
		message.value = null;
		changeCheck.check();
	}

	const CHANGE_CHECK_MESSAGES: Record<ChangeCheckOutcome["kind"], BranchToolbarMessage> = {
		"build-scheduled": { type: "success", text: "New commits found, build scheduled." },
		"changed-not-built": { type: "success", text: "New commits found; the project settings start no build for them." },
		unchanged: { type: "success", text: "No new commits." },
		finished: { type: "success", text: "Check finished." },
		failed: { type: "error", text: "Check for changes failed" },
		timeout: { type: "error", text: "The check is taking long; see the scan log of the project in Jenkins." },
	};

	function onChangeCheckDone(outcome: ChangeCheckOutcome) {
		const { type, text } = CHANGE_CHECK_MESSAGES[outcome.kind];
		message.value = { type, text: "detail" in outcome && outcome.detail ? `${text}: ${outcome.detail}` : text };
		// The build list waits for the new build to show up
		if (outcome.kind === "build-scheduled") onBuildStarted();
	}

	async function startBuild() {
		const fullName = job.value?.fullName;
		if (!fullName) return;
		isStarting.value = true;
		message.value = null;

		try {
			await jenkins.startBuild(fullName, parameters.value.length > 0 ? values.value : undefined);
			// The build shows up in the list as scheduled, no message needed
			showStartForm.value = false;
			notifyActivityChanged();
			onBuildStarted();
		} catch (err) {
			message.value = { type: "error", text: `Failed to start build: ${errorMessage(err)}` };
		} finally {
			isStarting.value = false;
		}
	}

	function cancelStart() {
		showStartForm.value = false;
	}

	return {
		parameters,
		parametersLoaded,
		values,
		showStartForm,
		isStarting,
		message,
		canCheckForChanges,
		isCheckingForChanges: changeCheck.isChecking,
		onBuildClick,
		checkForChanges,
		startBuild,
		cancelStart,
	};
}
