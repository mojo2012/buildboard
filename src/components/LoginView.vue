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

<script lang="ts" src="./LoginView.ts"></script>

<style scoped src="./LoginView.css"></style>
