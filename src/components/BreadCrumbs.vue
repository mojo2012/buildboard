<template>
  <nav class="breadcrumbs" :style="{ '--crumb-color': crumbColor }">
    <ul>
      <li v-for="(item, index) in items" :key="item" :class="{ active: index === items.length - 1 }">
        <span v-if="index < items.length - 1" class="crumb-link">
          {{ item }}
        </span>
        <span v-else class="crumb-text">{{ item }}</span>
        <span v-if="index < items.length - 1" class="separator">›</span>
      </li>
    </ul>
  </nav>
</template>

<script setup lang="ts">
import { computed } from 'vue';

interface Props {
  items: string[]
  color?: string
}

const props = defineProps<Props>()
const crumbColor = computed(() => props.color || '#000000')
</script>

<style scoped>
.breadcrumbs {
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
  border-bottom: 1px solid transparent;
  transition: border-color 0.2s;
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
