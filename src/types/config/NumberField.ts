import type { FieldBase } from "#app/types/config/FieldBase.ts";

export interface NumberField extends FieldBase {
	type: "number";
	placeholder?: string;
	min?: number;
	/** null = no value / unlimited */
	read: (root: Element) => number | null;
	write: (root: Element, value: number | null) => void;
}
