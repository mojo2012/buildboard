import { AbstractComponent } from "#app/types/AbstractComponent.ts";
import { decodeName } from "#app/utils/itemNames.ts";
import { Component, Prop, toNative } from "vue-facing-decorator";

type BranchKind = "main" | "develop" | "feature" | "bugfix" | "hotfix" | "release" | "experimental" | "other";

const BRANCH_PREFIXES: Array<[RegExp, BranchKind]> = [
	[/^(main|master)$/, "main"],
	[/^(develop|dev)$/, "develop"],
	[/^(feature|feat)\//, "feature"],
	[/^(bugfix|fix|bug)\//, "bugfix"],
	[/^hotfix\//, "hotfix"],
	[/^release\//, "release"],
	[/^(experimental|experiment)\//, "experimental"],
];

/**
 * Circle in the color of the last build status, with a glyph for the branch type
 * (main, develop, feature, ...). Used in the navigation tree and the branch list.
 */
@Component({})
class BranchStatusIcon extends AbstractComponent {
	/** Jenkins job name of the branch, e.g. "feature%2FINNO-1118" */
	@Prop({ type: String, required: true })
	public name!: string;

	/** Jenkins status color, e.g. "blue", "red_anime" */
	@Prop({ type: String })
	public color?: string;

	/** Branch job names are URL-encoded by Jenkins ("feature%2FINNO-1118") */
	public get kind(): BranchKind {
		const name = decodeName(this.name).toLowerCase();

		return BRANCH_PREFIXES.find(([pattern]) => pattern.test(name))?.[1] ?? "other";
	}

	/** The "_anime" suffix means a build is currently running */
	public get statusClasses(): string[] {
		const color = this.color ?? "";
		const status =
			{
				blue: "status-success",
				red: "status-failure",
				yellow: "status-unstable",
				aborted: "status-aborted",
			}[color.replace(/_anime$/, "")] ?? "status-unknown";

		return color.endsWith("_anime") ? [status, "status-building"] : [status];
	}
}

export default toNative(BranchStatusIcon);
