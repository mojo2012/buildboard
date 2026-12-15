/** Flow node ids from the hidden note of a "[Pipeline]" line */
export interface FlowNodeNote {
	id: string;
	/** Innermost enclosing block start ("{" lines and steps) */
	enclosing?: string;
	/** Block start this "}" closes */
	start?: string;
}
