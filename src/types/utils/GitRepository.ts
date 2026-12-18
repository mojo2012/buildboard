/** A Git repository linked from a project, with its web page */
export interface GitRepository {
	/** Repository name (last path segment) */
	label: string;
	/** Web page of the repository */
	url: string;
}
