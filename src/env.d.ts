/** Connection of the dev server (.env.local); not set in the plugin build, which uses the Jenkins session */
interface ImportMetaEnv {
	readonly VITE_JENKINS_SERVER: string;
	readonly VITE_JENKINS_USER: string;
	readonly VITE_JENKINS_API_TOKEN: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
