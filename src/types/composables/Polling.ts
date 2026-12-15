export interface Polling {
	/** Runs now and continues polling from there */
	refresh: () => Promise<void>;
	/** (Re)schedules the next run without running now, e.g. after the interval changed */
	schedule: () => void;
	stop: () => void;
}
