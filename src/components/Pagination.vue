<template>
  <nav class="pagination" aria-label="Pagination">
    <span class="range">{{ firstItem }}–{{ lastItem }} of {{ total }}</span>

    <div class="pages">
      <button type="button" class="page-btn" :disabled="pageModel <= 1" @click="goTo(pageModel - 1)" aria-label="Previous page">‹</button>
      <template v-for="(p, i) in visiblePages" :key="p ?? 'gap-' + i">
        <span v-if="p === null" class="gap">…</span>
        <button v-else type="button" class="page-btn" :class="{ active: p === pageModel }" :aria-current="p === pageModel ? 'page' : undefined" @click="goTo(p)">
          {{ p }}
        </button>
      </template>
      <button type="button" class="page-btn" :disabled="pageModel >= pageCount" @click="goTo(pageModel + 1)" aria-label="Next page">›</button>
    </div>

    <label class="page-size">
      Per page
      <SelectInput class="page-size" :model-value="String(pageSizeModel)"
                   :options="pageSizes.map(String)"
                   @update:model-value="onPageSizeChange" />
    </label>
  </nav>
</template>

<script lang="ts" src="./Pagination.ts"></script>

<style scoped src="./Pagination.css"></style>
