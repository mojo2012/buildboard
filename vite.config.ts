import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
	plugins: [vue()],
	server: {
		port: 3000,
		cors: false,
		proxy: {
			"/jenkins/": {
				target: "https://jenkins.dev-07.efriends.energy/",
				changeOrigin: true,
				secure: false,
				rewrite: (path) => path.replace(/^\/jenkins/, ""),
			},
		},
	},
});
