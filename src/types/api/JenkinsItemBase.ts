import type { JenkinsItemType } from "#app/types/api/JenkinsItemType.ts";

export interface JenkinsItemBase {
	_class: string;
	name: string;
	fullName: string;
	displayName: string;
	fullDisplayName: string;
	url: string;
	description?: string;
	type: JenkinsItemType;
}
