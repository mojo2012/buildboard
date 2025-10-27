import { createRouter, createWebHistory, type RouteRecordRaw } from "vue-router";

import BranchView from "#app/views/BranchView.vue";
import HomeView from "#app/views/HomeView.vue";

const routes: RouteRecordRaw[] = [
	{ name: "home", path: "/", component: HomeView },
	{ name: "branch", path: "/branch/:branch", component: BranchView },
];

export const router = createRouter({
	history: createWebHistory(),
	routes,
});
