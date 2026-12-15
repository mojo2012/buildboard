export interface JenkinsQueuedItem {
	id: number;
	url: string;
	jobFullName: string;
	displayName: string;
	/** Why the item is waiting, e.g. "Waiting for next available executor" */
	why?: string;
	inQueueSince: number;
	stuck: boolean;
}
