export class HttpError extends Error {
	public constructor(public status: number) {
		super(`Jenkins API error: HTTP ${status}`);
	}
}
