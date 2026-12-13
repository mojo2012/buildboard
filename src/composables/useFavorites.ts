import { ref } from "vue";

/** Bookmarked items (full names), remembered in localStorage */
const KEY = "buildboard.favorites";

function load(): string[] {
	try {
		const value = JSON.parse(localStorage.getItem(KEY) ?? "[]");
		return Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
	} catch {
		return [];
	}
}

export const favorites = ref<string[]>(load());
export const favoritesOpen = ref(localStorage.getItem(KEY + ".open") !== "false");

export function isFavorite(fullName: string): boolean {
	return favorites.value.includes(fullName);
}

export function toggleFavorite(fullName: string) {
	favorites.value = isFavorite(fullName)
		? favorites.value.filter((f) => f !== fullName)
		: [...favorites.value, fullName];
	localStorage.setItem(KEY, JSON.stringify(favorites.value));
}

export function toggleFavoritesOpen() {
	favoritesOpen.value = !favoritesOpen.value;
	localStorage.setItem(KEY + ".open", String(favoritesOpen.value));
}
