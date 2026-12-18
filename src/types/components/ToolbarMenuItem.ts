/** One entry of a ToolbarAction dropdown menu, opened in a new tab */
export interface ToolbarMenuItem {
	id: string;
	label: string;
	href: string;
	/** Tooltip */
	title?: string;
}
