export interface ParsedConfig {
	doc: Document;
	/** Original XML declaration, e.g. <?xml version='1.1' encoding='UTF-8'?> */
	declaration: string;
}
