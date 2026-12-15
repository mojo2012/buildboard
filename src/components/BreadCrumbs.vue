<template>
  <nav class="breadcrumbs" :style="{ '--crumb-color': crumbColor }">
    <ul>
      <li v-for="(crumb, index) in crumbs" :key="crumb.fullName" :class="{ active: index === crumbs.length - 1 }">
        <RouterLink v-if="index < crumbs.length - 1" :to="itemRoute(crumb.fullName)" class="crumb-link">
          {{ crumb.label }}
        </RouterLink>
        <span v-else class="crumb-text">{{ crumb.label }}</span>
        <span v-if="index < crumbs.length - 1" class="separator">›</span>
      </li>
    </ul>
  </nav>
</template>

<script lang="ts" src="./BreadCrumbs.ts"></script>

<style scoped src="./BreadCrumbs.css"></style>
