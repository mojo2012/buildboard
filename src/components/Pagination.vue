<script setup lang="ts">
import SelectInput from '#app/components/SelectInput.vue';
import { computed } from 'vue';

const props = withDefaults(defineProps<{
  total: number;
  pageSizes?: number[];
}>(), {
  pageSizes: () => [20, 50, 100],
});

const page = defineModel<number>('page', { required: true });
const pageSize = defineModel<number>('pageSize', { required: true });

const pageCount = computed(() => Math.max(1, Math.ceil(props.total / pageSize.value)));
const firstItem = computed(() => (props.total === 0 ? 0 : (page.value - 1) * pageSize.value + 1));
const lastItem = computed(() => Math.min(page.value * pageSize.value, props.total));

/**
 * Page numbers to show: first, last and a window around the current page,
 * with null as placeholder for skipped ranges ("…").
 */
const visiblePages = computed<Array<number | null>>(() => {
  const count = pageCount.value;
  const current = page.value;
  const pages = new Set<number>([1, count]);

  for (let p = current - 2; p <= current + 2; p++) {
    if (p >= 1 && p <= count) pages.add(p);
  }

  const sorted = [...pages].sort((a, b) => a - b);
  const result: Array<number | null> = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) result.push(null);
    result.push(p);
  });

  return result;
});

function goTo(target: number) {
  page.value = Math.min(Math.max(1, target), pageCount.value);
}

function onPageSizeChange(value: string) {
  // Keep the first visible item on screen when changing the page size
  const first = firstItem.value;
  pageSize.value = Number(value);
  page.value = Math.max(1, Math.ceil(first / pageSize.value));
}
</script>

<template>
  <nav class="pagination" aria-label="Pagination">
    <span class="range">{{ firstItem }}–{{ lastItem }} of {{ total }}</span>

    <div class="pages">
      <button type="button" class="page-btn" :disabled="page <= 1" @click="goTo(page - 1)" aria-label="Previous page">‹</button>
      <template v-for="(p, i) in visiblePages" :key="p ?? 'gap-' + i">
        <span v-if="p === null" class="gap">…</span>
        <button v-else type="button" class="page-btn" :class="{ active: p === page }" :aria-current="p === page ? 'page' : undefined" @click="goTo(p)">
          {{ p }}
        </button>
      </template>
      <button type="button" class="page-btn" :disabled="page >= pageCount" @click="goTo(page + 1)" aria-label="Next page">›</button>
    </div>

    <label class="page-size">
      Per page
      <SelectInput class="page-size" :model-value="String(pageSize)"
                   :options="pageSizes.map(String)"
                   @update:model-value="onPageSizeChange" />
    </label>
  </nav>
</template>

<style scoped>
.pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.75rem 0;
  font-size: 0.95rem;
  color: #444;
}

.range {
  min-width: 0;
  text-align: left;
  font-variant-numeric: tabular-nums;
}

.pages {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.page-btn {
  font: inherit;
  min-width: 2rem;
  height: 2rem;
  padding: 0 0.5rem;
  border: 1px solid #ccc;
  border-radius: 4px;
  background: white;
  cursor: pointer;
  font-variant-numeric: tabular-nums;
}

.page-btn:hover:not(:disabled):not(.active) {
  border-color: #999;
}

.page-btn.active {
  background: var(--primary-color);
  border-color: var(--primary-border-color);
  color: var(--primary-text-color);
  font-weight: 600;
  cursor: default;
}

.page-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.gap {
  padding: 0 0.25rem;
  color: #888;
}

.page-size {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 9rem;
  justify-content: flex-end;
}

/* Look of the dropdown: see style.css */
</style>
