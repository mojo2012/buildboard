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

<script setup lang="ts">
import { itemRoute } from '#app/routing/itemRoutes.ts';
import { displaySegments } from '#app/utils/itemNames.ts';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

interface Props {
  /** Jenkins full name of the current item, e.g. "Build/app/feature%2Fx" */
  fullName: string
  color?: string
}

const props = defineProps<Props>()

/** One crumb per ancestor (and the item itself), each linking to its own item page */
const crumbs = computed(() => {
  const segments = props.fullName.split('/').filter(Boolean)
  const labels = displaySegments(props.fullName)
  return segments.map((_, i) => ({
    label: labels[i],
    fullName: segments.slice(0, i + 1).join('/'),
  }))
})
const crumbColor = computed(() => props.color || '#000000')
</script>

<style scoped>
.breadcrumbs {
  /* Stays at the top of the content area while the page scrolls */
  position: sticky;
  top: 0;
  z-index: 2;

  height: 2rem;
  min-height: 2rem;
  max-height: 2rem;

  padding: 0.2rem;
  padding-left: 1rem;
  padding-right: 1rem;

  border-bottom: 1px solid var(--color-grey-dark);

  display: flex;
  align-items: center;
  font-family: sans-serif;
  font-size: 1rem;
  color: var(--crumb-color);
  background-color: var(--primary-background-color-light);
  /* fallback for --crumb-color set via inline style */
  --crumb-color: black;
}

ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

li {
  display: flex;
  align-items: center;
}

.crumb-link {
  text-decoration: none;
  color: var(--crumb-color);
}

.active .crumb-text {
  font-weight: bold;
  color: var(--crumb-color);
}

.separator {
  margin: 0 0.5rem;
  color: #aaa;
  user-select: none;
}

@media (max-width: 600px) {
  .breadcrumbs {
    font-size: 0.95rem;
  }

  ul {
    gap: 0.15rem;
  }

  .separator {
    margin: 0 0.3rem;
  }
}
</style>
