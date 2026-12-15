/**
 * A parameter definition, as used both for build parameters (before a build starts)
 * and for input steps (while a pipeline waits for input).
 */
export interface JenkinsParameterDefinition {
	/** Jenkins class short name, e.g. "BooleanParameterDefinition", "ChoiceParameterDefinition" */
	type: string;
	name: string;
	description?: string;
	defaultValue?: string | boolean;
	choices?: string[];
}
