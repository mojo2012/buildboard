import { createRouter, createWebHistory, type RouteRecordRaw } from "vue-router";

import { APP_BASE_PATH } from "#app/config/runtime.ts";
import { toPathSegments } from "#app/routing/itemRoutes.ts";
import HomeView from "#app/views/HomeView.vue";
import ItemView from "#app/views/ItemView.vue";

const routes: RouteRecordRaw[] = [
	{ name: "home", path: "/", component: HomeView },
	// Old links: /branch/... and /project/... (also with the whole path in one %2F-encoded segment)
	{ path: "/branch/:path+", redirect: (to) => ({ name: "item", params: { path: to.params.path } }) },
	{ path: "/project/:path+", redirect: (to) => ({ name: "item", params: { path: to.params.path } }) },
	// Every Jenkins item by its path, e.g. /Deployment/airflow prod/release/dev-07
	{ name: "item", path: "/:path+", component: ItemView },
];

export const router = createRouter({
	history: createWebHistory(APP_BASE_PATH),
	routes,
});

// Paths containing encoded slashes (/Build%2Fapp%2Fdevelop) are rewritten to the readable form
router.beforeEach((to) => {
	const param = to.params.path;
	if (to.name !== "item" || !Array.isArray(param)) return;

	const segments = toPathSegments(param.join("/"));
	if (segments.length !== param.length) {
		return { ...to, params: { ...to.params, path: segments }, replace: true };
	}
});
