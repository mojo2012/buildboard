import type { ToolbarIcon } from "#app/types/components/ToolbarIcon.ts";
import type { ToolbarMenuItem } from "#app/types/components/ToolbarMenuItem.ts";

/** A button (or link to Jenkins) of a Toolbar */
export interface ToolbarAction {
	id: string;
	label: string;
	icon?: ToolbarIcon;
	/** Tooltip */
	title?: string;
	/** Main action of the view (yellow) */
	primary?: boolean;
	disabled?: boolean;
	/** Something runs: the icon turns */
	busy?: boolean;
	/** Opens this URL in a new tab (e.g. "Open in Jenkins") instead of calling onClick */
	href?: string;
	/** Dropdown entries to choose from (instead of href/onClick) */
	menu?: ToolbarMenuItem[];
	onClick?: () => void;
	/** At the right end of the toolbar (e.g. links to Jenkins) */
	end?: boolean;
}
