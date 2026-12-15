/**
 * Config form for multibranch pipeline projects (WorkflowMultiBranchProject).
 * Everything not covered here stays editable in the XML tab.
 */
import { ifPresent, textField } from "#app/config/schema.ts";
import type { ConfigSchema } from "#app/types/config/ConfigSchema.ts";
import type { SelectField } from "#app/types/config/SelectField.ts";
import type { SelectOption } from "#app/types/config/SelectOption.ts";
import type { TextField } from "#app/types/config/TextField.ts";
import { generalSection, orphanedItemSection, scanTriggerSection } from "#app/config/schemas/common.ts";
import { findChild, findElement } from "#app/config/xml.ts";

/** The first branch source; most projects have exactly one */
const SOURCE = "sources/data/jenkins.branch.BranchSource/source";
const SOURCE_TRAITS = `${SOURCE}/traits`;

const DOCKER_CONFIG = "properties/org.jenkinsci.plugins.docker.workflow.declarative.FolderConfig";

/**
 * Traits are stored with SCM-specific class names (Bitbucket, GitHub, ...), e.g.
 * com.cloudbees.jenkins.plugins.bitbucket.trait.BranchDiscoveryTrait – so they are matched by suffix.
 */
function findTrait(root: Element, classSuffix: string): Element | null {
	const traits = findElement(root, SOURCE_TRAITS);
	return traits ? findChild(traits, (tag) => tag.endsWith(classSuffix)) : null;
}

function traitStrategyField(id: string, label: string, classSuffix: string, options: SelectOption[], help?: string): SelectField {
	return {
		id,
		type: "select",
		label,
		help,
		options,
		isAvailable: (root) => findTrait(root, classSuffix) !== null,
		read: (root) => findChild(findTrait(root, classSuffix)!, "strategyId")?.textContent?.trim() ?? "",
		write: (root, value) => {
			const strategy = findChild(findTrait(root, classSuffix)!, "strategyId");
			if (strategy) strategy.textContent = value;
		},
	};
}

function traitCredentialsField(id: string, label: string, classSuffix: string, help?: string): TextField {
	const credentialsOf = (root: Element) => findChild(findTrait(root, classSuffix)!, "credentialsId");

	return {
		id,
		type: "text",
		suggestionsKey: "credentials",
		label,
		help,
		isAvailable: (root) => findTrait(root, classSuffix) !== null,
		read: (root) => credentialsOf(root)?.textContent ?? "",
		write: (root, value) => {
			const credentials = credentialsOf(root);
			if (credentials) credentials.textContent = value;
		},
	};
}

export const multibranchSchema: ConfigSchema = {
	sections: [
		generalSection({ withDisabled: true }),
		{
			id: "branchSource",
			title: "Branch source",
			description: "Only the first branch source is shown. Additional sources can be edited in the XML tab.",
			isAvailable: ifPresent(SOURCE),
			fields: [
				textField({ label: "Server URL", path: `${SOURCE}/serverUrl`, onlyIfPresent: true, suggestionsKey: "servers" }),
				textField({ label: "Repository URL", path: `${SOURCE}/remote`, onlyIfPresent: true, suggestionsKey: "repositories" }),
				textField({ label: "Owner", path: `${SOURCE}/repoOwner`, onlyIfPresent: true }),
				textField({ label: "Repository", path: `${SOURCE}/repository`, onlyIfPresent: true, suggestionsKey: "repositories" }),
				textField({
					label: "Credentials",
					path: `${SOURCE}/credentialsId`,
					onlyIfPresent: true,
					help: "ID of the Jenkins credentials used to scan the repository.",
					suggestionsKey: "credentials",
				}),
				traitStrategyField("branchDiscovery", "Discover branches", ".BranchDiscoveryTrait", [
					{ value: "1", label: "Exclude branches that are also filed as PRs" },
					{ value: "2", label: "Only branches that are also filed as PRs" },
					{ value: "3", label: "All branches" },
				]),
				traitStrategyField("originPrDiscovery", "Discover pull requests from origin", ".OriginPullRequestDiscoveryTrait", [
					{ value: "1", label: "Merging the pull request with the current target branch revision" },
					{ value: "2", label: "The current pull request revision" },
					{ value: "3", label: "Both the current pull request revision and the pull request merged with the target" },
				]),
				traitStrategyField("forkPrDiscovery", "Discover pull requests from forks", ".ForkPullRequestDiscoveryTrait", [
					{ value: "1", label: "Merging the pull request with the current target branch revision" },
					{ value: "2", label: "The current pull request revision" },
					{ value: "3", label: "Both the current pull request revision and the pull request merged with the target" },
				]),
				traitCredentialsField(
					"sshCheckout",
					"Checkout over SSH with credentials",
					".SSHCheckoutTrait",
					"ID of the SSH credentials used for checkout."
				),
			],
		},
		{
			id: "buildConfiguration",
			title: "Build configuration",
			isAvailable: ifPresent("factory/scriptPath"),
			fields: [
				textField({
					label: "Script path",
					path: "factory/scriptPath",
					placeholder: "Jenkinsfile",
					help: "Location of the Jenkinsfile in the repository.",
				}),
			],
		},
		scanTriggerSection("repository"),
		orphanedItemSection("branches"),
		{
			id: "docker",
			title: "Pipeline model definition",
			isAvailable: ifPresent(DOCKER_CONFIG),
			fields: [
				textField({
					label: "Docker label",
					path: `${DOCKER_CONFIG}/dockerLabel`,
					help: "Agent label used for docker-based pipeline stages.",
				}),
				textField({ label: "Docker registry URL", path: `${DOCKER_CONFIG}/registry/url` }),
				textField({ label: "Registry credentials", path: `${DOCKER_CONFIG}/registry/credentialsId`, suggestionsKey: "credentials" }),
			],
		},
	],
};
