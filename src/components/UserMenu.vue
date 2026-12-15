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

        <button v-if="showLogout" type="button" class="btn logout-button" @click="$emit('logout')">
          Log out
        </button>

        <hr class="menu-separator" />
        <h4>Build information</h4>
        <div class="build-info muted">Version {{ buildVersion }} · {{ buildDate }}</div>
      </template>
    </div>
  </div>
</template>

<script lang="ts" src="./UserMenu.ts"></script>

<style scoped src="./UserMenu.css"></style>
