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

<script lang="ts" src="./BuildInfo.ts"></script>

<style scoped src="./BuildInfo.css"></style>
