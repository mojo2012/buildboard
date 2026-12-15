import type { NewItemKind } from "#app/types/config/NewItemKind.ts";
/** An item type the assistant offers, with the plugin it is missing (if any) */
export interface NewItemTypeOption {
	kind: NewItemKind;
	label: string;
	description: string;
	missingPlugin: string | null;
}
