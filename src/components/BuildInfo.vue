<script setup lang="ts">
import type { JenkinsBuild, JenkinsChangeSetItem } from '#app/api/JenkinsApi.ts';
import { useBuildDetails } from '#app/composables/useBuildDetails.ts';
import { buildDuration } from '#app/utils/builds.ts';
import { formatDateTime, formatDuration } from '#app/utils/format.ts';
import { gitRepositoryLinks, plainBranchName, repositoryName, type GitRepositoryLinks } from '#app/utils/gitLinks.ts';
import { decodeName, fullNameFromUrl } from '#app/utils/itemNames.ts';
import { computed } from 'vue';

/** General information about a build: status, timing, cause, revisions, changes, artifacts */
const props = defineProps<{
  build: JenkinsBuild;
}>();

const { details, error } = useBuildDetails(props.build);

interface ScmRevision {
  remoteUrl: string;
  branch: string;
  sha1: string;
  /** Web links (Bitbucket, GitHub, GitLab); null for unknown hosts */
  links: GitRepositoryLinks | null;
}

interface ChangeGroup {
  /** Revision of the repository the commits belong to, if it could be determined */
  revision?: ScmRevision;
  items: JenkinsChangeSetItem[];
}

function findActions(className: string): any[] {
  return (details.value?.actions ?? []).filter(a => a?._class === className);
}

const causes = computed(() =>
  findActions('hudson.model.CauseAction').flatMap(a => a.causes ?? [])
);

const queueTime = computed<number | undefined>(() =>
  findActions('jenkins.metrics.impl.TimeInQueueAction')[0]?.waitingDurationMillis
);

// A pipeline usually has several BuildData entries (the repo itself plus shared libraries)
const revisions = computed<ScmRevision[]>(() =>
  findActions('hudson.plugins.git.util.BuildData')
    .map(a => {
      const remoteUrl: string = a.remoteUrls?.[0] ?? '';
      return {
        remoteUrl,
        branch: plainBranchName(a.lastBuiltRevision?.branch?.[0]?.name ?? ''),
        sha1: a.lastBuiltRevision?.SHA1 ?? '',
        links: gitRepositoryLinks(remoteUrl),
      };
    })
    .filter(r => r.sha1)
);

/** Branch of the build's job: ".../job/feature%252Fx/12/" -> "feature/x" */
const jobBranch = () => decodeName(fullNameFromUrl(props.build.url).split('/').pop() ?? '');

/**
 * Commits per repository. Jenkins doesn't say which repository a change set belongs to,
 * but its newest commit is the revision that was checked out, so it matches one of the
 * revisions above (the project's repository or e.g. a shared library).
 */
const changeGroups = computed<ChangeGroup[]>(() => {
  const sets = (details.value?.changeSets ?? []).filter(cs => cs.items?.length);

  return sets.map(cs => {
    const commits = new Set(cs.items.map(item => item.commitId));
    const revision =
      revisions.value.find(rev => commits.has(rev.sha1)) ??
      // Fallback for a single change set: the repository checked out for the job's branch
      (sets.length === 1 ? revisions.value.find(rev => rev.branch === jobBranch()) : undefined);

    return { revision, items: cs.items };
  });
});

const hasChanges = computed(() => changeGroups.value.length > 0);

const duration = computed(() => (details.value ? buildDuration(details.value) : ''));
</script>

<template>
  <div class="build-info">
    <div v-if="error" class="info-error">Failed to load build details: {{ error }}</div>
    <div v-else-if="!details" class="info-loading">Loading build details...</div>

    <template v-else>
      <p v-if="details.description" class="description">{{ details.description }}</p>

      <dl class="info-grid">
        <dt>Build</dt>
        <dd><a :href="details.url" target="_blank" rel="noopener">{{ details.fullDisplayName }}</a></dd>

        <dt>Status</dt>
        <dd>{{ details.building ? 'IN PROGRESS' : (details.result ?? 'UNKNOWN') }}</dd>

        <dt>Started</dt>
        <dd>{{ formatDateTime(details.timestamp) }}</dd>

        <dt>Duration</dt>
        <dd>
          {{ duration }}
          <span v-if="details.building && details.estimatedDuration > 0" class="muted">
            (estimated {{ formatDuration(details.estimatedDuration) }})
          </span>
        </dd>

        <template v-if="queueTime !== undefined">
          <dt>Waiting in queue</dt>
          <dd>{{ formatDuration(queueTime) }}</dd>
        </template>

        <template v-if="details.builtOn">
          <dt>Built on</dt>
          <dd>{{ details.builtOn }}</dd>
        </template>

        <template v-if="causes.length">
          <dt>Cause</dt>
          <dd>
            <div v-for="(cause, i) in causes" :key="i">{{ cause.shortDescription }}</div>
          </dd>
        </template>

        <template v-if="revisions.length">
          <dt>Revision</dt>
          <dd>
            <div v-for="rev in revisions" :key="rev.remoteUrl + rev.sha1" class="revision">
              <template v-if="rev.links">
                <a :href="rev.links.url" target="_blank" rel="noopener" :title="rev.remoteUrl">{{ repositoryName(rev.remoteUrl) }}</a>
                <a v-if="rev.branch" :href="rev.links.branchUrl(rev.branch)" target="_blank" rel="noopener" class="branch-link">{{ rev.branch }}</a>
                <a :href="rev.links.commitUrl(rev.sha1)" target="_blank" rel="noopener" :title="rev.sha1"><code>{{ rev.sha1.substring(0, 8) }}</code></a>
              </template>
              <template v-else>
                <span :title="rev.remoteUrl">{{ repositoryName(rev.remoteUrl) }}</span>
                <span v-if="rev.branch" class="muted"> {{ rev.branch }}</span>
                <code :title="rev.sha1">{{ rev.sha1.substring(0, 8) }}</code>
              </template>
            </div>
          </dd>
        </template>

        <dt>Changes</dt>
        <dd>
          <span v-if="!hasChanges" class="muted">No changes</span>
          <div v-for="(group, g) in changeGroups" :key="g" class="change-group">
            <!-- Repository heading, needed when commits of several repositories are listed -->
            <div v-if="group.revision && changeGroups.length > 1" class="change-repository">
              <a v-if="group.revision.links" :href="group.revision.links.url" target="_blank" rel="noopener">{{ repositoryName(group.revision.remoteUrl) }}</a>
              <span v-else>{{ repositoryName(group.revision.remoteUrl) }}</span>
            </div>
            <ul class="change-list">
              <li v-for="change in group.items" :key="change.commitId">
                <a v-if="group.revision?.links" :href="group.revision.links.commitUrl(change.commitId)" target="_blank" rel="noopener"
                   :title="change.commitId"><code>{{ change.commitId.substring(0, 8) }}</code></a>
                <code v-else :title="change.commitId">{{ change.commitId.substring(0, 8) }}</code>
                {{ change.msg }}
                <span v-if="change.author" class="muted">({{ change.author.fullName }})</span>
              </li>
            </ul>
          </div>
        </dd>

        <template v-if="details.artifacts?.length">
          <dt>Artifacts</dt>
          <dd>
            <div v-for="artifact in details.artifacts" :key="artifact.relativePath">
              <a :href="details.url + 'artifact/' + artifact.relativePath" target="_blank" rel="noopener">
                {{ artifact.displayPath ?? artifact.fileName }}
              </a>
            </div>
          </dd>
        </template>
      </dl>
    </template>
  </div>
</template>

<style scoped>
.info-grid {
  display: grid;
  grid-template-columns: max-content 1fr;
  column-gap: 1.5rem;
  row-gap: 0.35rem;
  margin: 0;
}

dt {
  font-weight: 600;
  color: #444;
}

dd {
  margin: 0;
}

a {
  color: var(--color-link);
  text-decoration: none;
}

a:hover {
  text-decoration: underline;
}

code {
  font-family: monospace, monospace;
  font-size: 0.9em;
  background: #eee;
  padding: 0 0.3em;
  border-radius: 3px;
  margin-left: 0.4em;
}

.change-list code {
  margin-left: 0;
  margin-right: 0.4em;
}

.change-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.change-group + .change-group {
  margin-top: 0.5rem;
}

.change-repository {
  font-weight: 600;
}

.branch-link {
  margin-left: 0.4em;
}

/* Linked commit ids keep the code look, in link color */
a code {
  color: inherit;
}

.description {
  margin: 0 0 0.75rem;
}

.info-error {
  color: var(--color-error);
  text-align: center;
}

.info-loading {
  color: #666;
}
</style>
