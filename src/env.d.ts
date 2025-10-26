interface ImportMetaEnv {
	readonly VITE_JENKINS_SERVER: string;
	readonly VITE_JENKINS_USER: string;
	readonly VITE_JENKINS_API_TOKEN: string;
}

interface ImportMeta {
	readonly env: ImportMetaEnv;
}
