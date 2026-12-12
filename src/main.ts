import App from "#app/App.vue";
import { initJenkinsApi } from "#app/composables/useJenkinsApi.ts";
import { router } from "#app/routes.ts";
import "#app/style.css";
import { createApp } from "vue";

initJenkinsApi();

createApp(App)
	.use(router)
	.mount("#app");
