/** Timing of a pipeline stage (from the Pipeline Stage View plugin) */
export interface JenkinsStageTiming {
	name: string;
	/** e.g. "SUCCESS", "FAILED", "IN_PROGRESS", "NOT_EXECUTED" */
	status: string;
	startTimeMillis: number;
	durationMillis: number;
}
