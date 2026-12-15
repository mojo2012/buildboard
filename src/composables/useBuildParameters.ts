import type { JenkinsBuild, JenkinsParameterValues, JenkinsPendingInput } from "#app/api/JenkinsApi.ts";
import { defaultParameterValues } from "#app/components/params/ParameterForm.vue";
import { notifyActivityChanged } from "#app/composables/useActivitySignal.ts";
import { useBuildDetails } from "#app/composables/useBuildDetails.ts";
import { useJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { usePolling } from "#app/composables/usePolling.ts";
import { isWaitingForInput } from "#app/utils/builds.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { computed, effectScope, onScopeDispose, reactive, ref, watch, type EffectScope, type Ref } from "vue";

const INPUT_POLL_MS = 3000;

/** A value the build was started with, as shown read-only */
export interface BuildParameterValue {
	name: string;
	value: unknown;
	_class: string;
}

/** Everything the generic BuildParameters component renders for one build */
export interface BuildParametersState {
	error: string | null;
	isLoaded: boolean;
	pendingInputs: JenkinsPendingInput[];
	inputValues: Record<string, JenkinsParameterValues>;
	busyInputId: string | null;
	/** Waiting for input that can only be answered in Jenkins */
	showInputFallback: boolean;
	/** Values the build was started with */
	buildParameters: BuildParameterValue[];
	/** The pipeline used an input step at some point */
	usedInputSteps: boolean;
	description: string | null;
}

interface Entry {
	scope: EffectScope;
	users: number;
	/** The build as last seen in the view's list (its building flag stays current) */
	build: Ref<JenkinsBuild>;
	updateInputValues: (inputId: string, values: JenkinsParameterValues) => void;
	handleInput: (input: JenkinsPendingInput, action: "proceed" | "abort") => Promise<void>;
}

interface UseBuildParametersOptions {
	/** The builds of the owning view, so an open panel sees the current build state */
	builds: Ref<JenkinsBuild[]>;
	/** An input was submitted or aborted, so the build state changed */
	onInputHandled: (build: JenkinsBuild) => void;
}

/**
 * Parameters of the builds in a list: pending input steps (editable while a
 * build waits for input) and the values each build was started with.
 * Wired up by the owning view (BranchView, HomeView), which passes the state
 * through BranchDetails to the generic BuildParameters component as props and
 * calls the actions from its events.
 *
 * A build's state is only loaded and polled while its parameters panel is
 * shown (showParameters/hideParameters from the panel's mount/unmount), like
 * the component did on its own before; several panels can be open at once.
 */
export function useBuildParameters({ builds, onInputHandled }: UseBuildParametersOptions) {
	const jenkins = useJenkinsApi();

	/** Panel state by build URL; only builds whose panel is shown have an entry */
	const parameterStates = reactive(new Map<string, BuildParametersState>());
	const entries = new Map<string, Entry>();

	// The list is refreshed with new build objects; an open panel follows its build
	watch(builds, (current) => {
		for (const build of current) {
			const entry = entries.get(build.url);
			if (entry) entry.build.value = build;
		}
	});

	function showParameters(build: JenkinsBuild) {
		const existing = entries.get(build.url);
		if (existing) {
			existing.users++;
			existing.build.value = build;
			return;
		}

		const scope = effectScope();
		const entry = scope.run(() => createEntry(build, scope));
		if (!entry) return;
		entries.set(build.url, entry);
	}

	function createEntry(initialBuild: JenkinsBuild, scope: EffectScope): Entry {
		const build = ref(initialBuild);
		const { details, error: detailsError, refresh: refreshDetails } = useBuildDetails(initialBuild);

		const pendingInputs = ref<JenkinsPendingInput[]>([]);
		const inputValues = ref<Record<string, JenkinsParameterValues>>({});
		const busyInputId = ref<string | null>(null);
		const inputError = ref<string | null>(null);
		/** Jenkins can't list the pending inputs (Pipeline: REST API plugin missing) */
		const inputsUnavailable = ref(false);

		const state: BuildParametersState = reactive({
			error: computed(() => inputError.value ?? detailsError.value),
			isLoaded: computed(() => details.value !== null || detailsError.value !== null),
			pendingInputs,
			inputValues,
			busyInputId,
			showInputFallback: computed(
				() => inputsUnavailable.value && isWaitingForInput(details.value ?? build.value),
			),
			buildParameters: computed<BuildParameterValue[]>(() =>
				(details.value?.actions ?? [])
					.filter((a) => a?._class === "hudson.model.ParametersAction")
					.flatMap((a) => a.parameters ?? []),
			),
			usedInputSteps: computed(() =>
				(details.value?.actions ?? []).some(
					(a) => a?._class === "org.jenkinsci.plugins.workflow.support.steps.input.InputAction",
				),
			),
			description: computed(() => details.value?.description ?? null),
		});
		parameterStates.set(initialBuild.url, state);

		/** A pipeline can ask for several inputs one after another, so they are polled while it runs */
		async function loadPendingInputs() {
			if (!build.value.building && !details.value?.building) {
				pendingInputs.value = [];
				return;
			}

			try {
				const result = await jenkins.getPendingInputs(build.value);
				inputsUnavailable.value = result === null;
				const inputs = result ?? [];
				// Keep values the user already entered; initialize new inputs with their defaults
				for (const input of inputs) {
					inputValues.value[input.id] ??= defaultParameterValues(input.parameters);
				}
				pendingInputs.value = inputs;
				inputError.value = null;
			} catch (err) {
				inputError.value = errorMessage(err);
			}
		}

		usePolling(loadPendingInputs, () => (details.value?.building !== false ? INPUT_POLL_MS : null), {
			immediate: true,
		});

		async function handleInput(input: JenkinsPendingInput, action: "proceed" | "abort") {
			busyInputId.value = input.id;
			inputError.value = null;

			try {
				if (action === "proceed") {
					await jenkins.submitInput(input, inputValues.value[input.id] ?? {});
				} else {
					await jenkins.abortInput(input);
				}
				pendingInputs.value = pendingInputs.value.filter((i) => i.id !== input.id);
				refreshDetails();
				onInputHandled(build.value);
				notifyActivityChanged();
			} catch (err) {
				inputError.value = `Failed to ${action === "proceed" ? "submit" : "abort"} input: ${errorMessage(err)}`;
			} finally {
				busyInputId.value = null;
			}
		}

		return {
			scope,
			users: 1,
			build,
			updateInputValues: (inputId, values) => {
				inputValues.value[inputId] = values;
			},
			handleInput,
		};
	}

	function hideParameters(build: JenkinsBuild) {
		const entry = entries.get(build.url);
		if (!entry || --entry.users > 0) return;
		entries.delete(build.url);
		parameterStates.delete(build.url);
		// Stops the pending-input polling and releases the shared build details
		entry.scope.stop();
	}

	function updateInputValues(build: JenkinsBuild, inputId: string, values: JenkinsParameterValues) {
		entries.get(build.url)?.updateInputValues(inputId, values);
	}

	function submitInput(build: JenkinsBuild, input: JenkinsPendingInput) {
		void entries.get(build.url)?.handleInput(input, "proceed");
	}

	function abortInput(build: JenkinsBuild, input: JenkinsPendingInput) {
		void entries.get(build.url)?.handleInput(input, "abort");
	}

	// The view goes away with panels still open: stop their polling and details
	onScopeDispose(() => {
		for (const entry of entries.values()) entry.scope.stop();
		entries.clear();
		parameterStates.clear();
	});

	return { parameterStates, showParameters, hideParameters, updateInputValues, submitInput, abortInput };
}
