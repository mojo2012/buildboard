import { computed, ref, type ComputedRef } from "vue";

export interface CheckResult {
	status: "checking" | "ok" | "error";
	message?: string;
}

/**
 * An asynchronous check (e.g. "is this name taken?") whose result only counts for the input
 * it was made for: once the input (key) changes, the old result is no longer current, and
 * late answers for an outdated input are dropped.
 */
export function useKeyedCheck(
	key: () => string,
	/** Returns an error message, or null if fine */
	check: () => Promise<string | null>,
	/** Result if the check itself fails (e.g. network error) */
	onFailure: (error: unknown) => CheckResult
): { current: ComputedRef<CheckResult | null>; run: () => Promise<void>; markChecking: () => void } {
	const result = ref<(CheckResult & { key: string }) | null>(null);

	const current = computed(() => (result.value?.key === key() ? result.value : null));

	function markChecking() {
		result.value = { status: "checking", key: key() };
	}

	async function run() {
		const checkedKey = key();
		result.value = { status: "checking", key: checkedKey };

		let outcome: CheckResult;
		try {
			const error = await check();
			outcome = error ? { status: "error", message: error } : { status: "ok" };
		} catch (error) {
			outcome = onFailure(error);
		}

		if (result.value?.key === checkedKey) result.value = { ...outcome, key: checkedKey };
	}

	return { current, run, markChecking };
}
