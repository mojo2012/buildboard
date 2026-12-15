import type { FlowNodeNote } from "#app/types/utils/FlowNodeNote.ts";
import type { LogLineKind } from "#app/types/utils/LogLineKind.ts";

/**
 * Parses a Jenkins console log into nested, collapsible blocks.
 *
 * Pipeline logs mark their structure with "[Pipeline]" lines:
 *
 *   [Pipeline] stage
 *   [Pipeline] { (Build)      ← opens a named block (stage, parallel branch)
 *   [Pipeline] sh
 *   + npm ci                  ← regular output
 *   [Pipeline] }              ← closes a block
 *   [Pipeline] // stage       ← closing comment
 *
 * Named blocks become groups. Unnamed blocks ("[Pipeline] {" of node, withEnv, dir, ...) add no
 * group of their own. All "[Pipeline]" lines are dropped from the output. Logs without these
 * markers (e.g. freestyle jobs) stay plain text.
 *
 * Every "[Pipeline]" line carries a hidden console note (NewNodeConsoleNote) with the id of its
 * flow node, the id of the enclosing block and, for "}", the id of the block it closes. With it
 * the structure is exact even when parallel branches interleave, and every block lists its flow
 * nodes (items): their own logs, loaded from Jenkins, are its exact content.
 *
 * The children of a block are its content read from the combined log, the fallback when the logs
 * of the flow nodes can't be loaded: output lines carry no note, so they go to the block of the
 * step that started last, leaving out steps of skipped stages (these only evaluate their "when"
 * condition and print nothing). Without notes the braces are matched as a stack, so output of
 * parallel branches goes to the branch opened last.
 *
 * Output before the first named block (trigger, Jenkinsfile checkout, agent allocation) goes into
 * the preamble block. Logs without pipeline markers should show its content without a group.
 */

/** Hidden console note: ESC[8m ha:////<base64> ESC[0m */
export const CONSOLE_NOTE = /\x1b\[8mha:\/\/\/\/([^\x1b]*)\x1b\[0m/g;
const ANSI_SEQUENCE = /\x1b\[[0-9;]*[A-Za-z]/g;

export const PIPELINE_LINE = /^\[Pipeline\] (.*)$/;
export const NAMED_BLOCK_START = /^\{ \((.*)\)$/;
export const SKIPPED_STAGE = /^Stage "(.*)" skipped due to (.*)$/;
export const FAILED_BRANCH = /^Failed in branch (.*)$/;
const COMMAND_LINE = /^\+ /;
const ERROR_LINE = /^(ERROR:|FATAL:|\[ERROR\])/;

/** Plain text of a log chunk: without hidden console notes and ANSI colors */
export function stripConsoleMarkup(text: string): string {
	return text.replace(CONSOLE_NOTE, "").replace(ANSI_SEQUENCE, "");
}

export function lineKind(line: string): LogLineKind {
	return ERROR_LINE.test(line) ? "error" : COMMAND_LINE.test(line) ? "command" : "text";
}

/**
 * Output of a single flow node (raw, as Jenkins sends it) as segments. Skip messages are left
 * out: the header of the skipped stage shows them.
 */
export function flowNodeSegments(rawText: string, keyPrefix: string): Array<{ key: string; kind: LogLineKind; text: string }> {
	const segments: Array<{ key: string; kind: LogLineKind; text: string }> = [];
	const text = stripConsoleMarkup(rawText).replace(/\r?\n$/, "");
	if (!text) return segments;

	for (const rawLine of text.split("\n")) {
		const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
		if (SKIPPED_STAGE.test(line)) continue;
		const kind = lineKind(line);
		const last = segments[segments.length - 1];
		if (last?.kind === kind) last.text += "\n" + line;
		else segments.push({ key: `${keyPrefix}-${segments.length}`, kind, text: line });
	}
	return segments;
}

/**
 * Reads the flow node ids from an encoded console note, or null if it is another kind of note.
 *
 * Encoding (hudson.console.ConsoleNote): base64 of [byte -macLength, mac,] int length, then the
 * gzipped Java serialization of the note. A NewNodeConsoleNote has the String fields enclosing,
 * id and start, written in that order after the class descriptions.
 */
export async function decodeFlowNodeNote(base64: string): Promise<FlowNodeNote | null> {
	try {
		const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
		const macLength = -new Int8Array(bytes.buffer)[0];
		// Skip the MAC (if any) and the length of the serialized note
		const offset = macLength > 0 ? 1 + macLength + 4 : 4;

		const stream = new Blob([bytes.slice(offset)]).stream().pipeThrough(new DecompressionStream("gzip"));
		const body = new Uint8Array(await new Response(stream).arrayBuffer());
		const text = new TextDecoder("latin1").decode(body);
		if (!text.includes("NewNodeConsoleNote")) return null;

		// Field values follow the end of the class descriptions: TC_ENDBLOCKDATA (x), TC_NULL (p)
		let pos = text.lastIndexOf("xp") + 2;
		const values: (string | undefined)[] = [];
		const bodyView = new DataView(body.buffer);

		while (values.length < 3 && pos < body.length) {
			const tag = body[pos];
			if (tag === 0x70) {
				// TC_NULL
				values.push(undefined);
				pos += 1;
			} else if (tag === 0x74) {
				// TC_STRING: u16 length, then the (ASCII) characters
				const length = bodyView.getUint16(pos + 1);
				values.push(text.slice(pos + 3, pos + 3 + length));
				pos += 3 + length;
			} else if (tag === 0x71) {
				// TC_REFERENCE to an earlier object: not needed here
				values.push(undefined);
				pos += 5;
			} else {
				return null;
			}
		}

		const [enclosing, id, start] = values;
		return id ? { id, enclosing, start } : null;
	} catch {
		return null;
	}
}
