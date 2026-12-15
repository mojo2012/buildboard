import type { JenkinsApi } from "#app/api/JenkinsApi.ts";
import type { JenkinsUser } from "#app/types/api/JenkinsUser.ts";
import { errorMessage } from "#app/utils/errors.ts";
import { ref } from "vue";

/**
 * The user the app is connected as, for the profile menu in the header.
 * Wired up by the app shell, which calls load() once the app starts
 * (after login in standalone mode) and retry() when the menu is opened
 * after a failed load.
 */
export function useCurrentUser(jenkins: () => JenkinsApi) {
	const user = ref<JenkinsUser | null>(null);
	const error = ref<string | null>(null);

	async function load(): Promise<void> {
		error.value = null;
		try {
			user.value = await jenkins().getCurrentUser();
		} catch (err) {
			error.value = errorMessage(err);
		}
	}

	return { user, error, load };
}
