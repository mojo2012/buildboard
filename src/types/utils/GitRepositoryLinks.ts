export interface GitRepositoryLinks {
	/** Web page of the repository */
	url: string;
	commitUrl: (sha: string) => string;
	branchUrl: (branch: string) => string;
}
