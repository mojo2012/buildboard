import App from "#app/App.vue";
import "#app/routes.ts";
import { router } from "#app/routes.ts";
import "#app/style.css";
import { createApp } from "vue";

const env = import.meta.env;

console.info("Env keys:");
for (const key of Object.keys(env)) {
	console.log(`${key}`);
}

createApp(App)
	.use(router)
	.mount("#app");
