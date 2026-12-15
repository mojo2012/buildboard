/**
 * Declarative description of a configuration form for a Jenkins item type.
 *
 * Every field knows how to read its value from and write it into the config.xml
 * root element. ConfigForm.vue renders any schema, so supporting a new item type
 * only requires a new schema (see schemas/ and the registry in index.ts).
 */
import { findElement, getText, removeElement, setText } from "#app/config/xml.ts";
import type { SelectOption } from "#app/types/config/SelectOption.ts";
import type { FieldBase } from "#app/types/config/FieldBase.ts";
import type { TextField } from "#app/types/config/TextField.ts";
import type { CheckboxField } from "#app/types/config/CheckboxField.ts";
import type { NumberField } from "#app/types/config/NumberField.ts";
import type { SelectField } from "#app/types/config/SelectField.ts";

/* ------------------------------------------------------------------------- */
/* Field factories for the common case: one value stored in one XML element   */
/* ------------------------------------------------------------------------- */

interface PathFieldOptions {
	id?: string;
	suggestionsKey?: string;
	label: string;
	/** Element path relative to the config root, e.g. "factory/scriptPath" */
	path: string;
	help?: string;
	/** Only show the field if the element exists (for plugin-specific settings) */
	onlyIfPresent?: boolean;
	isAvailable?: (root: Element) => boolean;
}

function baseFromPath(options: PathFieldOptions): FieldBase {
	const presence = options.onlyIfPresent
		? (root: Element) => findElement(root, options.path) !== null
		: undefined;

	return {
		id: options.id ?? options.path,
		label: options.label,
		help: options.help,
		isAvailable: options.isAvailable ?? presence,
	};
}

export function textField(options: PathFieldOptions & { multiline?: boolean; placeholder?: string }): TextField {
	return {
		...baseFromPath(options),
		type: options.multiline ? "textarea" : "text",
		placeholder: options.placeholder,
		suggestionsKey: options.suggestionsKey,
		read: (root) => getText(root, options.path) ?? "",
		write: (root, value) => setText(root, options.path, value),
	};
}

export function checkboxField(options: PathFieldOptions): CheckboxField {
	return {
		...baseFromPath(options),
		type: "checkbox",
		read: (root) => getText(root, options.path)?.trim() === "true",
		write: (root, value) => setText(root, options.path, String(value)),
	};
}

export function numberField(
	options: PathFieldOptions & {
		/** Value Jenkins uses for "not set", e.g. -1 */
		unsetValue?: number;
		placeholder?: string;
		min?: number;
	}
): NumberField {
	const unset = options.unsetValue;

	return {
		...baseFromPath(options),
		type: "number",
		placeholder: options.placeholder,
		min: options.min,
		read: (root) => {
			const raw = getText(root, options.path)?.trim();
			if (raw === undefined || raw === "") return null;
			const value = Number(raw);
			return Number.isNaN(value) || value === unset ? null : value;
		},
		write: (root, value) => {
			if (value === null) {
				if (unset !== undefined) setText(root, options.path, String(unset));
				else removeElement(root, options.path);
			} else {
				setText(root, options.path, String(value));
			}
		},
	};
}

export function selectField(options: PathFieldOptions & { options: SelectOption[] }): SelectField {
	return {
		...baseFromPath(options),
		type: "select",
		options: options.options,
		read: (root) => getText(root, options.path)?.trim() ?? "",
		write: (root, value) => setText(root, options.path, value),
	};
}

/** Section that is only shown if the given element exists */
export function ifPresent(path: string): (root: Element) => boolean {
	return (root) => findElement(root, path) !== null;
}

