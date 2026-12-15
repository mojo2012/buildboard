export interface ConsoleOutputChunk {
	text: string;
	/** Byte offset to continue reading from */
	size: number;
	/** true while the build is still writing to its log */
	moreData: boolean;
}
