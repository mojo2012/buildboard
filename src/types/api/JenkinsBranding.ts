/** Logo, name and title of Jenkins' page header (e.g. set with the Customizable Header plugin) */
export interface JenkinsBranding {
	/** Image URL (also a data: URL for an inline SVG logo) */
	logoUrl?: string;
	/** e.g. "Jenkins" or the configured "eFriends" */
	name: string;
	/** Optional title next to it, e.g. "CI" */
	title?: string;
	/** Colors of Jenkins' header, if its theme sets them (CSS colors, e.g. "#ffcd1c") */
	headerBackground?: string;
	headerColor?: string;
	/** Accent color for buttons and highlights; defaults to the header background */
	primaryColor?: string;
}
