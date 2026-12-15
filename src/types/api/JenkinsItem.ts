import type { JenkinsContainer } from "#app/types/api/JenkinsContainer.ts";
import type { JenkinsJob } from "#app/types/api/JenkinsJob.ts";

export type JenkinsItem = JenkinsContainer | JenkinsJob;
