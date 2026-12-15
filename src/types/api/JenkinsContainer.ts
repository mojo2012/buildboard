import type { JenkinsItem } from "#app/types/api/JenkinsItem.ts";
import type { JenkinsItemBase } from "#app/types/api/JenkinsItemBase.ts";

/** An item containing other items: folder, organization folder or multibranch project */
export interface JenkinsContainer extends JenkinsItemBase {
	type: "folder" | "organization-folder" | "multibranch";
	jobs: JenkinsItem[];
}
