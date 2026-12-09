/**
 * Format duration in ms to h:mm:ss h, mm:ss min or 0:ss min
 */
export function formatDuration(ms: number): string {
	const totalSeconds = Math.floor(ms / 1000);
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;

	if (hours >= 1) {
		return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")} h`;
	}

	if (minutes < 1) {
		return `0:${String(seconds).padStart(2, "0")} min`;
	}

	return `${minutes}:${String(seconds).padStart(2, "0")} min`;
}

/**
 * Format timestamp to human-readable date and time (e.g. 2025-10-27 08:45)
 */
export function formatDateTime(timestamp: number): string {
	const date = new Date(timestamp);
	const yyyy = date.getFullYear();
	const mm = String(date.getMonth() + 1).padStart(2, "0");
	const dd = String(date.getDate()).padStart(2, "0");
	const hh = String(date.getHours()).padStart(2, "0");
	const min = String(date.getMinutes()).padStart(2, "0");

	return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

/**
 * Format a timestamp relative to now, e.g. "5 min ago", "3 d ago"
 */
export function formatRelativeTime(timestamp: number): string {
	const seconds = Math.floor((Date.now() - timestamp) / 1000);
	if (seconds < 60) return `${Math.max(0, seconds)} s ago`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} h ago`;

	return `${Math.floor(hours / 24)} d ago`;
}
