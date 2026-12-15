export interface CheckResult {
	status: "checking" | "ok" | "error";
	message?: string;
}
