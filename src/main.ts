import { createApp } from "vue";
import App from "./App.vue";
import "./style.css";

const env = import.meta.env;

console.info("Env keys:");
for (const key of Object.keys(env)) {
	console.log(`${key}`);
}

createApp(App).mount("#app");
