import type { ConfigField } from "#app/types/config/ConfigField.ts";

export interface ConfigSection {
	id: string;
	title: string;
	description?: string;
	isAvailable?: (root: Element) => boolean;
	fields: ConfigField[];
}
