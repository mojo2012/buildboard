/**
 * Templates for creating new Jenkins items.
 *
 * Every type produces a minimal config.xml; Jenkins fills in defaults for everything left out
 * and the item can be configured further afterwards. The Git setup mirrors the existing
 * projects on the server (Git branch source / Git SCM with credentials).
 */
import type { JenkinsCredential } from "#app/api/JenkinsApi.ts";
import { hostServiceName } from "#app/utils/gitLinks.ts";

export type NewItemKind = "multibranch" | "pipeline" | "freestyle" | "folder";

export interface NewItemType {
	kind: NewItemKind;
	label: string;
	description: string;
	/** Repository: required, optional or not applicable */
	repository: "required" | "optional" | "none";
	/** The item runs a Jenkinsfile from the repository */
	usesScriptPath: boolean;
	/** Builds a single branch (instead of discovering all of them) */
	usesBranch: boolean;
	/** Class of the item type; Jenkins offers it only if its plugin is installed */
	itemClass: string;
	/** Plugin that provides the item type, for the hint when it's missing */
	plugin: string;
	/** The config uses the Git plugin (for the repository) */
	requiresGit: boolean;
}

/** Whether the plugins for the item types are installed; unknown values count as installed */
export interface InstalledPlugins {
	itemClasses?: Set<string>;
	git: boolean;
}

/** Why the type can't be created on this Jenkins, or null if it can */
export function missingPlugin(type: NewItemType, installed: InstalledPlugins): string | null {
	if (installed.itemClasses && !installed.itemClasses.has(type.itemClass)) return type.plugin;
	if (type.requiresGit && !installed.git) return "Git";
	return null;
}

/** Without the Git plugin a freestyle project gets no repository */
export function repositoryMode(type: NewItemType, installed: InstalledPlugins): NewItemType["repository"] {
	return installed.git ? type.repository : "none";
}

export const newItemTypes: NewItemType[] = [
	{
		kind: "multibranch",
		label: "Multibranch Pipeline",
		description: "Discovers the branches of a repository and builds every branch that has a Jenkinsfile.",
		repository: "required",
		usesScriptPath: true,
		usesBranch: false,
		itemClass: "org.jenkinsci.plugins.workflow.multibranch.WorkflowMultiBranchProject",
		plugin: "Pipeline: Multibranch",
		requiresGit: true,
	},
	{
		kind: "pipeline",
		label: "Pipeline",
		description: "Runs the Jenkinsfile of one branch of a repository.",
		repository: "required",
		usesScriptPath: true,
		usesBranch: true,
		itemClass: "org.jenkinsci.plugins.workflow.job.WorkflowJob",
		plugin: "Pipeline",
		requiresGit: true,
	},
	{
		kind: "freestyle",
		label: "Freestyle project",
		description: "Classic job with build steps configured in Jenkins, optionally checking out a repository.",
		repository: "optional",
		usesScriptPath: false,
		usesBranch: true,
		itemClass: "hudson.model.FreeStyleProject",
		plugin: "Jenkins core",
		requiresGit: false,
	},
	{
		kind: "folder",
		label: "Folder",
		description: "Groups other items.",
		repository: "none",
		usesScriptPath: false,
		usesBranch: false,
		itemClass: "com.cloudbees.hudson.plugins.folder.Folder",
		plugin: "Folders",
		requiresGit: false,
	},
];

export interface NewItemOptions {
	kind: NewItemKind;
	description: string;
	repositoryUrl: string;
	credentialsId: string;
	/** Path of the Jenkinsfile in the repository */
	scriptPath: string;
	/** Branch to build, e.g. "main" (pipeline and freestyle) */
	branch: string;
	/** Multibranch: scan the repository for new/deleted branches once a day */
	periodicScan: boolean;
}

/** Characters Jenkins doesn't allow in item names */
const UNSAFE_NAME_CHARACTERS = /[?*/\\%!@#$^&|<>[\]:;]/;

/** Quick client-side check of a new item name; the server check follows separately */
export function validateItemName(name: string): string | null {
	const trimmed = name.trim();
	if (!trimmed) return "Please enter a name.";
	if (trimmed !== name) return "The name must not start or end with spaces.";
	if (trimmed === "." || trimmed === "..") return `“${trimmed}” is not an allowed name.`;
	const unsafe = trimmed.match(UNSAFE_NAME_CHARACTERS);
	if (unsafe) return `“${unsafe[0]}” is not allowed in names.`;
	return null;
}

/* ---------------------------------------------------------------------------------------------
 * Repository URLs
 * ------------------------------------------------------------------------------------------- */

const SSH_URL = /^(?:ssh:\/\/)?[\w.-]+@[\w.-]+(?::\d+)?[:/].+/;
const HTTP_URL = /^https?:\/\/[^/\s]+\/\S+/;

export function isSshUrl(url: string): boolean {
	return SSH_URL.test(url.trim()) && !/^https?:/.test(url.trim());
}

/** Format check only; whether the repository exists is checked by Jenkins */
export function validateRepositoryUrl(url: string): string | null {
	const trimmed = url.trim();
	if (!trimmed) return "Please enter the repository URL.";
	if (/\s/.test(trimmed)) return "The URL must not contain spaces.";
	if (!SSH_URL.test(trimmed) && !HTTP_URL.test(trimmed) && !trimmed.startsWith("file:")) {
		return "Expected a Git URL like git@bitbucket.org:team/repo.git or https://bitbucket.org/team/repo.git.";
	}
	return null;
}

/* ---------------------------------------------------------------------------------------------
 * Credentials
 * ------------------------------------------------------------------------------------------- */

/** Credentials Git can use: username/password (HTTPS) and SSH keys */
export function isRepositoryCredential(credential: JenkinsCredential): boolean {
	return /Username with password|SSH/i.test(credential.typeName);
}

export function isSshCredential(credential: JenkinsCredential | undefined): boolean {
	return /SSH/i.test(credential?.typeName ?? "");
}

/**
 * Credentials for a repository URL: the ones used last for this kind of URL if still there,
 * otherwise the first of the matching kind (SSH key for SSH URLs), preferably named after
 * the host ("bitbucket" for ssh.bitbucket.org).
 */
export function suggestCredentials(credentials: JenkinsCredential[], url: string, lastUsed?: string): string {
	if (lastUsed && credentials.some((c) => c.id === lastUsed)) return lastUsed;

	const ssh = isSshUrl(url);
	const service = hostServiceName(url);
	const mentionsHost = (c: JenkinsCredential) => !!service && `${c.id} ${c.displayName}`.toLowerCase().includes(service);

	const matching = credentials
		.filter((c) => isSshCredential(c) === ssh)
		.sort((a, b) => Number(mentionsHost(b)) - Number(mentionsHost(a)));

	return matching[0]?.id ?? "";
}

/* ---------------------------------------------------------------------------------------------
 * config.xml
 * ------------------------------------------------------------------------------------------- */

function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

/** Text element; empty values become an empty element */
function element(name: string, value: string): string {
	return value ? `<${name}>${escapeXml(value)}</${name}>` : `<${name}/>`;
}

/** Indents every line of a block by the given number of levels (2 spaces each) */
function indent(block: string, levels: number): string {
	const pad = "  ".repeat(levels);
	return block
		.split("\n")
		.map((line) => (line ? pad + line : line))
		.join("\n");
}

/** "main" -> "*\/main"; full specs ("*\/main", "refs/heads/main", "origin/main") are kept */
function branchSpec(branch: string): string {
	const trimmed = branch.trim() || "main";
	return trimmed.includes("/") || trimmed.includes("*") ? trimmed : `*/${trimmed}`;
}

function gitScm(options: NewItemOptions): string {
	return `<scm class="hudson.plugins.git.GitSCM">
  <configVersion>2</configVersion>
  <userRemoteConfigs>
    <hudson.plugins.git.UserRemoteConfig>
      ${element("url", options.repositoryUrl.trim())}
      ${element("credentialsId", options.credentialsId)}
    </hudson.plugins.git.UserRemoteConfig>
  </userRemoteConfigs>
  <branches>
    <hudson.plugins.git.BranchSpec>
      ${element("name", branchSpec(options.branch))}
    </hudson.plugins.git.BranchSpec>
  </branches>
  <doGenerateSubmoduleConfigurations>false</doGenerateSubmoduleConfigurations>
  <submoduleCfg class="empty-list"/>
  <extensions/>
</scm>`;
}

function multibranchXml(options: NewItemOptions): string {
	const owner = `<owner class="org.jenkinsci.plugins.workflow.multibranch.WorkflowMultiBranchProject" reference="../.."/>`;
	const triggers = options.periodicScan
		? `<triggers>
    <com.cloudbees.hudson.plugins.folder.computed.PeriodicFolderTrigger>
      <spec>H H/4 * * *</spec>
      <interval>86400000</interval>
    </com.cloudbees.hudson.plugins.folder.computed.PeriodicFolderTrigger>
  </triggers>`
		: `<triggers/>`;

	return `<?xml version="1.1" encoding="UTF-8"?>
<org.jenkinsci.plugins.workflow.multibranch.WorkflowMultiBranchProject>
  <actions/>
  ${element("description", options.description)}
  <properties/>
  <folderViews class="jenkins.branch.MultiBranchProjectViewHolder">
    ${owner}
  </folderViews>
  <healthMetrics/>
  <icon class="jenkins.branch.MetadataActionFolderIcon">
    ${owner}
  </icon>
  <orphanedItemStrategy class="com.cloudbees.hudson.plugins.folder.computed.DefaultOrphanedItemStrategy">
    <pruneDeadBranches>true</pruneDeadBranches>
    <daysToKeep>-1</daysToKeep>
    <numToKeep>-1</numToKeep>
    <abortBuilds>false</abortBuilds>
  </orphanedItemStrategy>
  ${triggers}
  <disabled>false</disabled>
  <sources class="jenkins.branch.MultiBranchProject$BranchSourceList">
    <data>
      <jenkins.branch.BranchSource>
        <source class="jenkins.plugins.git.GitSCMSource">
          <id>${crypto.randomUUID()}</id>
          ${element("remote", options.repositoryUrl.trim())}
          ${element("credentialsId", options.credentialsId)}
          <traits>
            <jenkins.plugins.git.traits.BranchDiscoveryTrait/>
          </traits>
        </source>
        <strategy class="jenkins.branch.DefaultBranchPropertyStrategy">
          <properties class="empty-list"/>
        </strategy>
      </jenkins.branch.BranchSource>
    </data>
    ${owner}
  </sources>
  <factory class="org.jenkinsci.plugins.workflow.multibranch.WorkflowBranchProjectFactory">
    ${owner}
    ${element("scriptPath", options.scriptPath.trim() || "Jenkinsfile")}
  </factory>
</org.jenkinsci.plugins.workflow.multibranch.WorkflowMultiBranchProject>
`;
}

function pipelineXml(options: NewItemOptions): string {
	return `<?xml version="1.1" encoding="UTF-8"?>
<flow-definition>
  <actions/>
  ${element("description", options.description)}
  <keepDependencies>false</keepDependencies>
  <properties/>
  <definition class="org.jenkinsci.plugins.workflow.cps.CpsScmFlowDefinition">
${indent(gitScm(options), 2)}
    ${element("scriptPath", options.scriptPath.trim() || "Jenkinsfile")}
    <lightweight>true</lightweight>
  </definition>
  <triggers/>
  <disabled>false</disabled>
</flow-definition>
`;
}

function freestyleXml(options: NewItemOptions): string {
	const scm = options.repositoryUrl.trim() ? indent(gitScm(options), 1) : `  <scm class="hudson.scm.NullSCM"/>`;

	return `<?xml version="1.1" encoding="UTF-8"?>
<project>
  <actions/>
  ${element("description", options.description)}
  <keepDependencies>false</keepDependencies>
  <properties/>
${scm}
  <canRoam>true</canRoam>
  <disabled>false</disabled>
  <blockBuildWhenDownstreamBuilding>false</blockBuildWhenDownstreamBuilding>
  <blockBuildWhenUpstreamBuilding>false</blockBuildWhenUpstreamBuilding>
  <triggers/>
  <concurrentBuild>false</concurrentBuild>
  <builders/>
  <publishers/>
  <buildWrappers/>
</project>
`;
}

function folderXml(options: NewItemOptions): string {
	return `<?xml version="1.1" encoding="UTF-8"?>
<com.cloudbees.hudson.plugins.folder.Folder>
  <actions/>
  ${element("description", options.description)}
  <properties/>
  <folderViews class="com.cloudbees.hudson.plugins.folder.views.DefaultFolderViewHolder">
    <views>
      <hudson.model.AllView>
        <owner class="com.cloudbees.hudson.plugins.folder.Folder" reference="../../../.."/>
        <name>All</name>
        <filterExecutors>false</filterExecutors>
        <filterQueue>false</filterQueue>
        <properties class="hudson.model.View$PropertyList"/>
      </hudson.model.AllView>
    </views>
    <tabBar class="hudson.views.DefaultViewsTabBar"/>
  </folderViews>
  <healthMetrics/>
  <icon class="com.cloudbees.hudson.plugins.folder.icons.StockFolderIcon"/>
</com.cloudbees.hudson.plugins.folder.Folder>
`;
}

/** The config.xml for a new item */
export function buildNewItemXml(options: NewItemOptions): string {
	switch (options.kind) {
		case "multibranch":
			return multibranchXml(options);
		case "pipeline":
			return pipelineXml(options);
		case "freestyle":
			return freestyleXml(options);
		case "folder":
			return folderXml(options);
	}
}
