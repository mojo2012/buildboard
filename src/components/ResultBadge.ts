import type { JenkinsBuild } from "#app/types/api/JenkinsBuild.ts";
import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { Component, Prop, toNative } from "vue-facing-decorator";

/** Colored badge with the status of a build (SUCCESS, FAILURE, IN PROGRESS, NEEDS INPUT, ...) */
@Component({})
class ResultBadge extends AbstractComponent {
	@Prop({ type: [String, null] })
	public result?: JenkinsBuild["result"] | null;

	@Prop({ type: Boolean })
	public building?: boolean;

	@Prop({ type: Boolean })
	public waitingForInput?: boolean;

	/** Waits in the queue, not started yet */
	@Prop({ type: Boolean })
	public queued?: boolean;

	/** Cancel was requested, the build hasn't stopped yet */
	@Prop({ type: Boolean })
	public cancelling?: boolean;

	/** Overrides the label, e.g. "NO BUILDS" */
	@Prop({ type: String })
	public label?: string;

	public get cssClass(): string {
		if (this.cancelling) return "result-cancelling";
		if (this.waitingForInput) return "result-waiting";
		if (this.queued) return "result-queued";
		if (this.building) return "result-building";
		switch (this.result) {
			case "SUCCESS":
				return "result-success";
			case "FAILURE":
				return "result-failure";
			case "UNSTABLE":
				return "result-unstable";
			case "ABORTED":
				return "result-aborted";
			case "NOT_BUILT":
				return "result-notbuilt";
			default:
				return "result-unknown";
		}
	}

	public get text(): string {
		if (this.label) return this.label;
		if (this.cancelling) return "CANCELLING";
		if (this.waitingForInput) return "NEEDS INPUT";
		if (this.queued) return "SCHEDULED";
		if (this.building) return "IN PROGRESS";
		return this.result ?? "UNKNOWN";
	}
}

export default toNative(ResultBadge);
