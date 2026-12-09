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

export interface ParsedConfig {
	doc: Document;
	/** Original XML declaration, e.g. <?xml version='1.1' encoding='UTF-8'?> */
	declaration: string;
}

const DECLARATION_PATTERN = /^\s*<\?xml[^?]*\?>\s*/;

export function parseConfigXml(xml: string): ParsedConfig {
	// Jenkins writes XML 1.1 declarations, which browsers' XML parsers don't accept.
	// The declaration is stripped for parsing and restored on serialization.
	const declaration = xml.match(DECLARATION_PATTERN)?.[0].trim() ?? "";
	const body = xml.replace(DECLARATION_PATTERN, "");

	const doc = new DOMParser().parseFromString(body, "application/xml");
	const parserError = doc.getElementsByTagName("parsererror")[0];

	if (parserError) {
		throw new ConfigParseError(parserError.textContent?.trim() || "Invalid XML");
	}

	return { doc, declaration };
}

export function serializeConfigXml(config: ParsedConfig): string {
	const body = new XMLSerializer().serializeToString(config.doc);

	return config.declaration ? `${config.declaration}\n${body}` : body;
}

/**
 * Parses the XML, lets `modify` change the root element and returns the serialized result.
 */
export function modifyConfigXml(xml: string, modify: (root: Element) => void): string {
	const config = parseConfigXml(xml);
	modify(config.doc.documentElement);

	return serializeConfigXml(config);
}

function childElements(parent: Element): Element[] {
	return Array.from(parent.children);
}

/** Finds the first direct child whose tag name matches (string) or satisfies (predicate) */
export function findChild(parent: Element, name: string | ((tagName: string) => boolean)): Element | null {
	const matches = typeof name === "string" ? (tag: string) => tag === name : name;

	return childElements(parent).find((el) => matches(el.tagName)) ?? null;
}

export function findElement(root: Element, path: string): Element | null {
	let current: Element | null = root;

	for (const name of splitPath(path)) {
		current = current ? findChild(current, name) : null;
	}

	return current;
}

/** Like findElement, but creates missing elements along the path */
export function ensureElement(root: Element, path: string): Element {
	let current = root;

	for (const name of splitPath(path)) {
		current = findChild(current, name) ?? appendIndented(current, current.ownerDocument.createElement(name));
	}

	return current;
}

export function getText(root: Element, path: string): string | undefined {
	return findElement(root, path)?.textContent ?? undefined;
}

export function setText(root: Element, path: string, value: string): void {
	ensureElement(root, path).textContent = value;
}

export function removeElement(root: Element, path: string): void {
	const el = findElement(root, path);
	if (el) removeIndented(el);
}

/**
 * Appends a child and keeps the indentation style of the surrounding document.
 */
export function appendIndented(parent: Element, child: Element): Element {
	const doc = parent.ownerDocument;
	const parentIndent = indentationOf(parent);
	const childIndent = parentIndent + "  ";
	const last = parent.lastChild;

	if (last?.nodeType === Node.TEXT_NODE && !last.textContent?.trim()) {
		// Parent already has children: reuse the closing whitespace for the new child
		parent.insertBefore(doc.createTextNode("\n" + childIndent), last);
		parent.insertBefore(child, last);
	} else if (parent.childNodes.length === 0) {
		parent.appendChild(doc.createTextNode("\n" + childIndent));
		parent.appendChild(child);
		parent.appendChild(doc.createTextNode("\n" + parentIndent));
	} else {
		parent.appendChild(child);
	}

	return child;
}

function removeIndented(el: Element): void {
	const prev = el.previousSibling;
	if (prev?.nodeType === Node.TEXT_NODE && !prev.textContent?.trim()) {
		prev.remove();
	}
	el.remove();
}

function indentationOf(el: Element): string {
	const prev = el.previousSibling;
	if (prev?.nodeType === Node.TEXT_NODE) {
		const match = prev.textContent?.match(/\n([ \t]*)$/);
		if (match) return match[1];
	}
	return "";
}

function splitPath(path: string): string[] {
	return path.split("/").filter(Boolean);
}
