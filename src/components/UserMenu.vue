<script setup lang="ts">
const buildVersion = __BUILD_VERSION__;
const buildDate = __BUILD_DATE__;
import type { JenkinsUser } from '#app/api/JenkinsApi.ts';
import { useDismiss } from '#app/composables/useDismiss.ts';
import { useJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { logoutStandalone } from '#app/composables/useStandaloneAuth.ts';
import { IS_STANDALONE } from '#app/config/runtime.ts';
import { errorMessage } from '#app/utils/errors.ts';
import { computed, ref, useTemplateRef } from 'vue';

/**
 * Header menu of the user the app is connected as: profile and links to the
 * account settings in Jenkins.
 */
const jenkins = useJenkinsApi();

const user = ref<JenkinsUser | null>(null);
const error = ref<string | null>(null);
const isOpen = ref(false);

const menuElement = useTemplateRef<HTMLElement>('menu');
useDismiss(menuElement, () => isOpen.value, close);

/** Account settings pages of Jenkins (relative to the user's profile URL) */
const settingsPages = [
  { path: 'account/', label: 'Profile', hint: 'Name, e-mail, description' },
  { path: 'security/', label: 'Security', hint: 'Password, API tokens, SSH keys, sessions' },
  { path: 'appearance/', label: 'Appearance', hint: 'Theme' },
  { path: 'preferences/', label: 'Preferences', hint: 'Time zone, default view, search' },
  { path: 'credentials/', label: 'Credentials', hint: 'Personal credentials' },
  { path: 'builds', label: 'My builds', hint: 'Builds started by you' },
];

async function load() {
  error.value = null;
  try {
    user.value = await jenkins.getCurrentUser();
  } catch (err) {
    error.value = errorMessage(err);
  }
}

load();

/** "Jenkins Admin" -> "JA", "admin" -> "AD" */
const initials = computed(() => {
  const name = user.value?.fullName ?? '';
  const words = name.split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : name.slice(0, 2);
  return letters.toUpperCase() || '?';
});

function settingsUrl(path: string): string {
  return new URL(path, user.value!.url.replace(/\/?$/, '/')).toString();
}

function toggle() {
  isOpen.value = !isOpen.value;
  // Retry when opening after a failed load
  if (isOpen.value && error.value) load();
}

function close() {
  isOpen.value = false;
}
</script>

<template>
  <div ref="menu" class="user-menu">
    <button type="button" class="header-button" @click="toggle"
            :title="user ? `${user.fullName} (${user.id})` : 'Account'"
            aria-haspopup="true" :aria-expanded="isOpen" aria-label="Account">
      <span v-if="user" class="avatar" aria-hidden="true">{{ initials }}</span>
      <svg v-else viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
        <circle cx="10" cy="7" r="3.5" fill="none" stroke="currentColor" stroke-width="1.5" />
        <path d="M3.5 17c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      </svg>
    </button>

    <div v-if="isOpen" class="header-dropdown dropdown">
      <div v-if="error" class="dropdown-error">Failed to load the user: {{ error }}</div>
      <div v-else-if="!user" class="dropdown-empty">Loading...</div>

      <template v-else>
        <div class="profile">
          <span class="avatar avatar-large" aria-hidden="true">{{ initials }}</span>
          <div class="profile-text">
            <div class="profile-name">{{ user.fullName }}</div>
            <div class="muted">{{ user.id }}</div>
            <div v-if="user.email" class="muted profile-email" :title="user.email">{{ user.email }}</div>
          </div>
        </div>
        <p v-if="user.description" class="description">{{ user.description }}</p>

        <hr class="menu-separator" />
        <h4>Manage in Jenkins</h4>
        <ul role="menu">
          <li v-for="page in settingsPages" :key="page.path" role="none">
            <a :href="settingsUrl(page.path)" target="_blank" rel="noopener" role="menuitem" class="settings-link" @click="close">
              <span class="link-text">
                <span class="link-label">{{ page.label }}</span>
                <span class="link-hint">{{ page.hint }}</span>
              </span>
              <svg class="external-icon" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                <path d="M9 3h4v4M13 3L7.5 8.5M11.5 9.5V13h-8.5V4.5H6.5" fill="none" stroke="currentColor" stroke-width="1.4"
                      stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </a>
          </li>
        </ul>

        <button v-if="IS_STANDALONE" type="button" class="btn logout-button" @click="logoutStandalone">
          Log out
        </button>

        <hr class="menu-separator" />
        <h4>Build information</h4>
        <div class="build-info muted">Version {{ buildVersion }} · {{ buildDate }}</div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.user-menu {
  position: relative;
}

.avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.6rem;
  height: 1.6rem;
  border-radius: 50%;
  /* Inverted header colors */
  background: var(--header-text-color);
  color: var(--primary-color);
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.avatar-large {
  flex-shrink: 0;
  width: 2.5rem;
  height: 2.5rem;
  font-size: 0.95rem;
}

.dropdown {
  width: 19rem;
}

.profile {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem;
}

.profile-text {
  min-width: 0;
  line-height: 1.35;
}

.profile-name {
  font-weight: 600;
}

.profile-email {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.description {
  margin: -0.25rem 0.75rem 0.5rem;
  color: var(--color-muted);
  font-size: 0.85rem;
}

h4 {
  margin: 0;
  padding: 0.5rem 0.75rem 0.3rem;
  font-size: 0.8rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #666;
}

ul {
  list-style: none;
  margin: 0;
  padding: 0 0 0.35rem;
}

.settings-link {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.35rem 0.75rem;
  color: inherit;
  text-decoration: none;
}

.settings-link:hover,
.settings-link:focus-visible {
  outline: none;
  background: var(--primary-background-color);
}

.link-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.link-hint {
  font-size: 0.8rem;
  color: var(--color-muted);
}

.external-icon {
  flex-shrink: 0;
  color: #999;
}

.dropdown-empty {
  padding: 1rem;
  color: #777;
  text-align: center;
}

.logout-button {
  display: flex;
  justify-content: center;
  width: calc(100% - 1.5rem);
  margin: 0.35rem 0.75rem 0.75rem;
}

.dropdown-error {
  padding: 1rem;
  color: var(--color-error);
  text-align: center;
}
.menu-separator {
  border: none;
  border-top: 1px solid var(--color-grey-light, #ddd);
  margin: 0.5rem 0.75rem;
}
.build-info {
  padding: 0 0.75rem 0.75rem;
  font-size: 0.85rem;
}
</style>
