import type { BuildAction } from "#app/types/utils/BuildAction.ts";

export interface PendingBuildAction {
	action: BuildAction;
	/** A harder stop offered because the build is still running after a while */
	escalation?: "terminate" | "kill";
}
