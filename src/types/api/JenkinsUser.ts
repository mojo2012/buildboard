/** The user the app is connected as */
export interface JenkinsUser {
	id: string;
	fullName: string;
	description?: string;
	email?: string;
	/** Profile page in Jenkins, e.g. https://jenkins.example.com/user/admin */
	url: string;
}
