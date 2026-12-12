import App from "#app/App.vue";
import { initJenkinsApi, JENKINS_URL } from "#app/composables/useJenkinsApi.ts";
import { initStandaloneAuth } from "#app/composables/useStandaloneAuth.ts";
import { IS_STANDALONE } from "#app/config/runtime.ts";
import { router } from "#app/routes.ts";
import "#app/style.css";
import { createApp } from "vue";

async function start() {
	// Standalone, ask the container for an existing session first, so the API client
	// knows the Jenkins root path of the connected host (and App can show the login mask)
	const session = await initStandaloneAuth();
	initJenkinsApi(session.jenkinsRootPath ?? "/");

	if (!IS_STANDALONE) {
		// The favicon of Jenkins (it needs no login)
		document.querySelector<HTMLLinkElement>("link[rel~=icon]")!.href = new URL("favicon.svg", JENKINS_URL).toString();
	}

	createApp(App)
		.use(router)
		.mount("#app");
}

void start();
