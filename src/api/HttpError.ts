/** A Jenkins request failed with an HTTP error status */
export class HttpError extends Error {
	public constructor(
		public readonly status: number,
		/** Jenkins' own explanation, if it sent one (e.g. "A job already exists with the name ‘x’") */
		jenkinsMessage?: string
	) {
		super(jenkinsMessage ? `${jenkinsMessage} (HTTP ${status})` : `Jenkins API error: HTTP ${status}`);
	}
}
