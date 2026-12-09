import App from "#app/App.vue";
import { initJenkinsApi, JENKINS_URL } from "#app/composables/useJenkinsApi.ts";
import { router } from "#app/routes.ts";
import "#app/style.css";
import { createApp } from "vue";

initJenkinsApi();

// The favicon of Jenkins (it needs no login)
document.querySelector<HTMLLinkElement>("link[rel~=icon]")!.href = new URL("favicon.svg", JENKINS_URL).toString();

createApp(App)
	.use(router)
	.mount("#app");
