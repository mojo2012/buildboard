import type { JenkinsParameterDefinition } from "#app/types/api/JenkinsParameterDefinition.ts";

/** An input step a running pipeline is waiting for */
export interface JenkinsPendingInput {
	id: string;
	message: string;
	proceedText: string;
	parameters: JenkinsParameterDefinition[];
	/** Relative URL of the input, e.g. /job/x/15/input/<id>/ */
	inputUrl: string;
}
