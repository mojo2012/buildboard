import vue from "@vitejs/plugin-vue";
import { defineConfig, type UserConfig } from "vite";

// https://vite.dev/config/
export default defineConfig(({ mode }): UserConfig => {
	// `vite build --mode plugin`: the app for the Jenkins plugin (jenkins-plugin/), served by Jenkins
	// itself and using the browser's Jenkins session
	if (mode === "plugin") {
		return {
			plugins: [vue()],
			// Relative asset URLs: the plugin serves the app below any path (it sets <base href>)
			base: "./",
			// No .env values in the bundle: the credentials of the dev setup must not end up in the plugin
			envPrefix: "BUILDBOARD_PLUGIN_",
			build: {
				outDir: "jenkins-plugin/target/frontend",
				emptyOutDir: true,
			},
		};
	}

	// `vite build --mode standalone`: the app for the Docker container (server/index.mjs serves
	// it and proxies Jenkins after login, see README "Run standalone with Docker")
	if (mode === "standalone") {
		// `npm run dev:standalone` runs this config inside the standalone server
		// (Vite middleware mode, same port). The proxy below only matters when Vite
		// is started on its own (`vite dev --mode standalone`): then /auth and
		// /jenkins go to the separately running backend.
		const backend = process.env.BUILDBOARD_STANDALONE_BACKEND ?? "http://localhost:8090";
		return {
			plugins: [vue()],
			// No .env values in the bundle: the credentials of the dev setup must not end up in the image
			envPrefix: "BUILDBOARD_STANDALONE_",
			build: {
				outDir: "dist",
				emptyOutDir: true,
			},
			server: {
				port: 3010,
				strictPort: true,
				cors: false,
				proxy: {
					"/auth/": { target: backend, changeOrigin: true },
					"/jenkins/": { target: backend, changeOrigin: true },
				},
			},
		};
	}

	return {
		plugins: [vue()],
		server: {
			port: 3010,
			// Fail instead of moving to another port when 3010 is taken
			strictPort: true,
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
	};
});
