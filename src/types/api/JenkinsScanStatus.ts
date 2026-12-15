import type { JenkinsBranchScanResult } from "#app/types/api/JenkinsBranchScanResult.ts";

/** State of the branch indexing (multibranch scan), read from its log */
export interface JenkinsScanStatus {
	running: boolean;
	/** e.g. "SUCCESS", "FAILURE"; undefined while running or if never scanned */
	result?: string;
	startedAt?: number;
	/** Duration as written by Jenkins, e.g. "20 sec" */
	duration?: string;
	/** What the scan found per branch (by decoded name, e.g. "feature/x"); only once it finished */
	branches?: Record<string, JenkinsBranchScanResult>;
}
