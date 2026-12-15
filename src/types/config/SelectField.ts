import type { FieldBase } from "#app/types/config/FieldBase.ts";
import type { SelectOption } from "#app/types/config/SelectOption.ts";

export interface SelectField extends FieldBase {
	type: "select";
	/** Static options, or computed from the config (e.g. to include an unknown current value) */
	options: SelectOption[] | ((root: Element) => SelectOption[]);
	read: (root: Element) => string;
	write: (root: Element, value: string) => void;
}
