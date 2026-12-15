/** Whether the plugins for the item types are installed; unknown values count as installed */
export interface InstalledPlugins {
	itemClasses?: Set<string>;
	git: boolean;
}
