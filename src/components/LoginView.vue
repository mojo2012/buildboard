<script setup lang="ts">
import { loginStandalone, useStandaloneAuth } from '#app/composables/useStandaloneAuth.ts';
import { initJenkinsApi } from '#app/composables/useJenkinsApi.ts';
import { publicUrl } from '#app/config/runtime.ts';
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
    <!-- Same look as the New item dialog: header, body, fields and actions -->
    <form class="login-dialog" @submit.prevent="login">
      <header class="dialog-header">
        <img :src="publicUrl('favicon.svg')" class="login-icon" alt="" />
        <h1>Buildboard</h1>
      </header>

      <div class="dialog-body">
        <p class="login-hint">Connect to your Jenkins instance.</p>

        <div class="field">
          <label for="login-host">Jenkins host</label>
          <div>
            <input id="login-host" v-model="host" list="buildboard-hosts" type="text" required autocomplete="url"
                   placeholder="https://jenkins.example.com" />
            <datalist id="buildboard-hosts">
              <option v-for="knownHost in hosts" :key="knownHost" :value="knownHost" />
            </datalist>
          </div>
        </div>

        <div class="field">
          <label for="login-username">User name</label>
          <div>
            <input id="login-username" v-model="username" type="text" required autocomplete="username" />
          </div>
        </div>

        <div class="field">
          <label for="login-token">API token</label>
          <div>
            <input id="login-token" v-model="apiToken" type="password" required autocomplete="current-password" />
            <small class="field-help">In Jenkins: your user → Security → API Token. The token stays on this server, never in the browser.</small>
          </div>
        </div>

        <p v-if="error" class="message message-error" role="alert">{{ error }}</p>

        <div class="login-actions">
          <button type="submit" class="btn btn-primary" :disabled="isLoggingIn">
            {{ isLoggingIn ? 'Connecting…' : 'Log in' }}
          </button>
        </div>
      </div>
    </form>
  </main>
</template>

<style scoped>
/* The login is a dialog like "New item": same header, fields and buttons */
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  box-sizing: border-box;
  background: rgba(0, 0, 0, 0.35);
}

.login-dialog {
  width: min(36rem, 100%);
  border-radius: 8px;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25);
  color: #222;
  background: white;
  text-align: left;
}

.dialog-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem 0.75rem 1.5rem;
  border-bottom: 1px solid var(--color-grey-light);
}

.login-icon {
  width: 1.75rem;
  height: 1.75rem;
}

.dialog-header h1 {
  margin: 0;
  font-size: 1.25rem;
}

.dialog-body {
  padding: 1.25rem 1.5rem 1.5rem;
}

.login-hint {
  margin: 0 0 1.25rem;
  color: #666;
}

.field {
  display: grid;
  grid-template-columns: 9rem minmax(0, 1fr);
  column-gap: 1rem;
  align-items: start;
  margin-bottom: 0.75rem;
}

.field > label {
  font-weight: 500;
  color: #333;
  line-height: var(--control-height);
}

.field > div {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.field input {
  width: 100%;
}

.field-help {
  color: #777;
}

.login-actions {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-top: 1.5rem;
}

.login-actions .btn-primary {
  margin-left: auto;
}

@media (max-width: 32rem) {
  .field {
    grid-template-columns: 1fr;
  }

  .field > label {
    line-height: 1.5;
  }
}
</style>
