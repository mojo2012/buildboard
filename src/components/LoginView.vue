<script setup lang="ts">
import { loginStandalone, useStandaloneAuth } from '#app/composables/useStandaloneAuth.ts';
import { initJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { errorMessage } from '#app/utils/errors.ts';
import { ref } from 'vue';

/**
 * Login mask of the standalone container: Jenkins host, user name and API token.
 * Recently used hosts are remembered in localStorage and offered in the host
 * field's dropdown, so switching between Jenkins instances is one click.
 */
const HOSTS_KEY = 'buildboard.standalone.hosts';
const MAX_HOSTS = 8;

const session = useStandaloneAuth();

function storedHosts(): string[] {
  try {
    const hosts = JSON.parse(localStorage.getItem(HOSTS_KEY) ?? '[]');
    return Array.isArray(hosts) ? hosts.filter((host) => typeof host === 'string') : [];
  } catch {
    return [];
  }
}

const hosts = ref<string[]>(storedHosts());
const host = ref(hosts.value[0] ?? session.value?.defaultHost ?? '');
const username = ref('');
const apiToken = ref('');
const error = ref<string | null>(null);
const isLoggingIn = ref(false);

function rememberHost(usedHost: string) {
  hosts.value = [usedHost, ...hosts.value.filter((known) => known !== usedHost)].slice(0, MAX_HOSTS);
  try {
    localStorage.setItem(HOSTS_KEY, JSON.stringify(hosts.value));
  } catch {
    // Storage full or disabled: the dropdown just stays as it was
  }
}

async function login() {
  error.value = null;
  isLoggingIn.value = true;
  try {
    const result = await loginStandalone(host.value, username.value, apiToken.value);
    if (result.host) rememberHost(result.host);
    // From now on the API client talks through the container's proxy
    initJenkinsApi(result.jenkinsRootPath ?? '/');
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    isLoggingIn.value = false;
    apiToken.value = '';
  }
}
</script>

<template>
  <main class="login-page">
    <form class="login-card" @submit.prevent="login">
      <h1>Buildboard</h1>
      <p class="login-hint">Connect to your Jenkins instance.</p>

      <label>
        Jenkins host
        <input v-model="host" list="buildboard-hosts" type="text" required autocomplete="url"
               placeholder="https://jenkins.example.com" />
        <datalist id="buildboard-hosts">
          <option v-for="knownHost in hosts" :key="knownHost" :value="knownHost" />
        </datalist>
      </label>

      <label>
        User name
        <input v-model="username" type="text" required autocomplete="username" />
      </label>

      <label>
        API token
        <input v-model="apiToken" type="password" required autocomplete="current-password" />
        <span class="field-hint">In Jenkins: your user → Security → API Token. The token stays on this server, never in the browser.</span>
      </label>

      <p v-if="error" class="message message-error" role="alert">{{ error }}</p>

      <button type="submit" class="btn btn-primary login-button" :disabled="isLoggingIn">
        {{ isLoggingIn ? 'Connecting…' : 'Log in' }}
      </button>
    </form>
  </main>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  box-sizing: border-box;
  background: var(--background-color, #fff);
}

.login-card {
  width: min(24rem, 100%);
  display: flex;
  flex-direction: column;
  gap: 1rem;
  padding: 2rem;
  border: 1px solid var(--color-grey-dark);
  border-radius: 0.75rem;
  background: var(--primary-background-color-light);
  text-align: left;
}

h1 {
  margin: 0;
  font-size: 1.6rem;
}

.login-hint {
  margin: -0.5rem 0 0;
  color: #666;
}

label {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-weight: 600;
}

input {
  font: inherit;
  font-weight: normal;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--color-grey-dark);
  border-radius: 0.4rem;
}

.field-hint {
  font-weight: normal;
  font-size: 0.85rem;
  color: #666;
}

.login-button {
  padding: 0.65rem;
  font-size: 1rem;
}
</style>
