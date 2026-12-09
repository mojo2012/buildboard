/** JSON values in localStorage; unreadable or missing values give the fallback, write errors are ignored */
export function readStored<T extends object>(key: string, fallback: T): T {
	try {
		const stored = JSON.parse(localStorage.getItem(key) ?? "null");
		return stored && typeof stored === "object" ? { ...fallback, ...stored } : fallback;
	} catch {
		return fallback;
	}
}

export function writeStored(key: string, value: unknown): void {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// Storage full or disabled: not worth bothering the user
	}
}
