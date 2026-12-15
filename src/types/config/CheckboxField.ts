import type { FieldBase } from "#app/types/config/FieldBase.ts";

export interface CheckboxField extends FieldBase {
	type: "checkbox";
	read: (root: Element) => boolean;
	write: (root: Element, value: boolean) => void;
}
