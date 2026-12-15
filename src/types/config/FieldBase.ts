export interface FieldBase {
	id: string;
	label: string;
	help?: string;
	/** Hide the field if the setting doesn't apply to this config (default: always shown) */
	isAvailable?: (root: Element) => boolean;
}
