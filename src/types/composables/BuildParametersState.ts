import type { BuildParameterValue } from "#app/types/composables/BuildParameterValue.ts";
import type { JenkinsParameterValues } from "#app/types/api/JenkinsParameterValues.ts";
import type { JenkinsPendingInput } from "#app/types/api/JenkinsPendingInput.ts";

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
