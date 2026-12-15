export type ChangeCheckOutcome =
	| { kind: "build-scheduled" | "changed-not-built" | "unchanged" | "finished" }
	| { kind: "failed" | "timeout"; detail?: string };
