<template>
  <RouterLink :to="{ name: 'home' }" class="header-brand" :title="branding.title ? `${branding.name} ${branding.title}` : branding.name">
    <img v-if="branding.logoUrl" :src="branding.logoUrl" class="brand-logo" alt="" />
    <span class="brand-name">{{ branding.name }}</span>
    <span v-if="branding.title" class="brand-title">{{ branding.title }}</span>
  </RouterLink>
</template>

<script lang="ts" src="./HeaderBrand.ts"></script>

<style scoped src="./HeaderBrand.css"></style>
