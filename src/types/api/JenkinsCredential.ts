/** A stored credential (only id and description, never the secret) */
export interface JenkinsCredential {
	id: string;
	displayName: string;
	/** e.g. "Username with password", "SSH Username with private key", "Secret text" */
	typeName: string;
}
