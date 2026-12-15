export interface JenkinsChangeSetItem {
	commitId: string;
	msg: string;
	timestamp: number;
	author?: { fullName: string };
}
