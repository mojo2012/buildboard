export interface JenkinsBranchScanResult {
	/** New commits since the last scan (or a new branch) */
	changed: boolean;
	/** Jenkins started a build for it (depends on the project's build strategies) */
	buildScheduled: boolean;
}
