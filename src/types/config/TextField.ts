import type { FieldBase } from "#app/types/config/FieldBase.ts";

export interface TextField extends FieldBase {
	type: "text" | "textarea";
	/** Autocomplete suggestions, supplied by the view under this key */
	suggestionsKey?: string;
	placeholder?: string;
	read: (root: Element) => string;
	write: (root: Element, value: string) => void;
}
