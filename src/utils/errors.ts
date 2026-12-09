/** Readable message of anything thrown (Error, HttpError, string, ...) */
export function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
