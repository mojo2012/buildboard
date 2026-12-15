/**
 * Config sections shared by several item types (folders, multibranch projects, organization folders, ...).
 */
import { checkboxField, ifPresent, numberField, textField } from "#app/config/schema.ts";
import type { ConfigSection } from "#app/types/config/ConfigSection.ts";
import type { SelectField } from "#app/types/config/SelectField.ts";
import type { SelectOption } from "#app/types/config/SelectOption.ts";
import { ensureElement, findElement, getText, removeElement, setText } from "#app/config/xml.ts";

export function generalSection(options: { withDisabled?: boolean } = {}): ConfigSection {
	return {
		id: "general",
		title: "General",
		fields: [
			textField({ label: "Display name", path: "displayName", help: "Shown instead of the job name if set." }),
			textField({ label: "Description", path: "description", multiline: true }),
			...(options.withDisabled
				? [checkboxField({ label: "Disabled", path: "disabled", help: "No new builds are started while disabled." })]
				: []),
		],
	};
}

/* ------------------------------------------------------------------------- */
/* Periodic scan (cloudbees-folder PeriodicFolderTrigger)                     */
/* ------------------------------------------------------------------------- */

const PERIODIC_TRIGGER = "triggers/com.cloudbees.hudson.plugins.folder.computed.PeriodicFolderTrigger";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// Same choices as the Jenkins UI (PeriodicFolderTrigger.doFillIntervalItems)
const SCAN_INTERVALS: Array<{ label: string; ms: number }> = [
	{ label: "1 minute", ms: MINUTE },
	{ label: "2 minutes", ms: 2 * MINUTE },
	{ label: "3 minutes", ms: 3 * MINUTE },
	{ label: "5 minutes", ms: 5 * MINUTE },
	{ label: "10 minutes", ms: 10 * MINUTE },
	{ label: "15 minutes", ms: 15 * MINUTE },
	{ label: "20 minutes", ms: 20 * MINUTE },
	{ label: "25 minutes", ms: 25 * MINUTE },
	{ label: "30 minutes", ms: 30 * MINUTE },
	{ label: "1 hour", ms: HOUR },
	{ label: "2 hours", ms: 2 * HOUR },
	{ label: "4 hours", ms: 4 * HOUR },
	{ label: "8 hours", ms: 8 * HOUR },
	{ label: "12 hours", ms: 12 * HOUR },
	{ label: "1 day", ms: DAY },
	{ label: "2 days", ms: 2 * DAY },
	{ label: "1 week", ms: 7 * DAY },
	{ label: "2 weeks", ms: 14 * DAY },
	{ label: "4 weeks", ms: 28 * DAY },
];

/**
 * Jenkins stores both the interval and a cron spec that decides how often the trigger
 * wakes up to check whether the interval has elapsed. Mirrors PeriodicFolderTrigger.toCrontab,
 * so both values stay consistent when the interval is changed here.
 */
function scanIntervalToCrontab(ms: number): string {
	if (ms <= 5 * MINUTE) return "* * * * *";
	if (ms <= 30 * MINUTE) return "H/5 * * * *";
	if (ms <= HOUR) return "H/15 * * * *";
	if (ms <= 8 * HOUR) return "H/30 * * * *";
	if (ms <= DAY) return "H H/4 * * *";
	if (ms <= 2 * DAY) return "H H/12 * * *";
	return "H H * * *";
}

function periodicScanField(label: string, help: string): SelectField {
	const NONE = "";

	return {
		id: "periodicScan",
		type: "select",
		label,
		help,
		options: (root) => {
			const options: SelectOption[] = [
				{ value: NONE, label: "Never (scan only on events / manually)" },
				...SCAN_INTERVALS.map((i) => ({ value: String(i.ms), label: i.label })),
			];
			// Keep a non-standard interval selectable instead of silently changing it
			const current = getText(root, `${PERIODIC_TRIGGER}/interval`)?.trim();
			if (current && !options.some((o) => o.value === current)) {
				options.push({ value: current, label: `${Math.round(Number(current) / MINUTE)} minutes (custom)` });
			}
			return options;
		},
		read: (root) => (findElement(root, PERIODIC_TRIGGER) ? getText(root, `${PERIODIC_TRIGGER}/interval`)?.trim() ?? NONE : NONE),
		write: (root, value) => {
			if (value === NONE) {
				removeElement(root, PERIODIC_TRIGGER);
				return;
			}
			const ms = Number(value);
			ensureElement(root, PERIODIC_TRIGGER);
			setText(root, `${PERIODIC_TRIGGER}/spec`, scanIntervalToCrontab(ms));
			setText(root, `${PERIODIC_TRIGGER}/interval`, String(ms));
		},
	};
}

export function scanTriggerSection(subject: string): ConfigSection {
	return {
		id: "scanTriggers",
		title: "Scan triggers",
		fields: [
			periodicScanField(
				"Periodically scan if not otherwise run",
				`Rescans the ${subject} in this interval unless a scan was triggered otherwise (e.g. by a webhook).`
			),
		],
	};
}

/* ------------------------------------------------------------------------- */
/* Orphaned item strategy (what happens to items that disappeared)            */
/* ------------------------------------------------------------------------- */

const ORPHANED = "orphanedItemStrategy";

export function orphanedItemSection(subject: string): ConfigSection {
	return {
		id: "orphanedItems",
		title: `Orphaned ${subject}`,
		description: `What happens to ${subject} that no longer exist in the source.`,
		isAvailable: ifPresent(ORPHANED),
		fields: [
			checkboxField({ label: `Discard old ${subject}`, path: `${ORPHANED}/pruneDeadBranches` }),
			numberField({
				label: "Days to keep",
				path: `${ORPHANED}/daysToKeep`,
				unsetValue: -1,
				min: 1,
				placeholder: "unlimited",
				isAvailable: (root) => getText(root, `${ORPHANED}/pruneDeadBranches`)?.trim() === "true",
			}),
			numberField({
				label: "Max # to keep",
				path: `${ORPHANED}/numToKeep`,
				unsetValue: -1,
				min: 1,
				placeholder: "unlimited",
				isAvailable: (root) => getText(root, `${ORPHANED}/pruneDeadBranches`)?.trim() === "true",
			}),
			checkboxField({
				label: "Abort builds",
				path: `${ORPHANED}/abortBuilds`,
				help: `Aborts running builds of ${subject} that are being removed.`,
				onlyIfPresent: true,
			}),
		],
	};
}
