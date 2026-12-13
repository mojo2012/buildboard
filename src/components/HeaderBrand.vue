<script setup lang="ts">
import { useBranding } from '#app/composables/useBranding.ts';
import { RouterLink } from 'vue-router';

/** Logo, name and title of Jenkins as configured there (e.g. "eFriends" and "CI"); links to the start page */
const branding = useBranding();
</script>

<template>
  <RouterLink :to="{ name: 'home' }" class="header-brand" :title="branding.title ? `${branding.name} ${branding.title}` : branding.name">
    <img v-if="branding.logoUrl" :src="branding.logoUrl" class="brand-logo" alt="" />
    <span class="brand-name">{{ branding.name }}</span>
    <span v-if="branding.title" class="brand-title">{{ branding.title }}</span>
  </RouterLink>
</template>

<style scoped>
.header-brand {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-width: 0;
  margin-left: 0.25rem;
  color: inherit;
  text-decoration: none;
  white-space: nowrap;
}

.brand-logo {
  height: 1.75rem;
  width: auto;
  flex-shrink: 0;
}

/* The text box is trimmed to the capital letters (cap height to baseline), so they are centered
   on the logo; otherwise the room for descenders below the baseline pushes them up */
.brand-name,
.brand-title {
  font-size: 1.05rem;
  line-height: 1;
  text-box: trim-both cap alphabetic;
}

.brand-name {
  font-weight: bold;
}

/* Set apart from the name, like the title in Jenkins' header; the divider reaches above and
   below the letters */
.brand-title {
  padding: 0.3rem 0 0.3rem 0.5rem;
  border-left: 1px solid color-mix(in srgb, var(--header-text-color) 25%, transparent);
  font-weight: bolder;
}
/* Mobile: no room for the server name next to the header icons */
@media (max-width: 880px) {
  .brand-title {
    display: none;
  }
}
</style>
