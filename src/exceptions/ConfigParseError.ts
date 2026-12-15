/**
 * Helpers to read and modify a Jenkins config.xml in place.
 *
 * The document is edited as DOM, so every element the UI doesn't know about
 * (plugin settings, references, ...) is preserved untouched when saving.
 *
 * Paths are child element names separated by "/", relative to the root element,
 * e.g. "orphanedItemStrategy/daysToKeep". Jenkins element names contain dots
 * (class names), which is why CSS selectors are not used here.
 */

export class ConfigParseError extends Error {}
