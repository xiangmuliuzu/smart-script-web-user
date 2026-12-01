<template>
  <button type="button" class="filter-toggle" :class="{ 'filter-toggle-vertical': vertical }" aria-label="筛选 / 搜索" :aria-expanded="expanded" :aria-controls="controls">
    <span class="filter-arrow" aria-hidden="true"></span>
  </button>
</template>

<script setup>
defineProps({ expanded: Boolean, controls: String, vertical: Boolean })
</script>

<style scoped>
.filter-toggle { display: grid; place-items: center; flex: none; width: 32px; height: 32px; padding: 0; border: 1px solid var(--rule-2); border-radius: var(--radius); background: var(--paper-2); color: var(--indigo); }
.filter-toggle:hover { background: var(--indigo-wash); }
.filter-toggle-vertical { --filter-arrow-closed: -45deg; --filter-arrow-open: 135deg; }
.filter-arrow { width: 7px; height: 7px; border: solid currentColor; border-width: 0 0 1.5px 1.5px; transform: rotate(var(--filter-arrow-closed, 45deg)); transition: transform 240ms ease; }
.filter-toggle[aria-expanded='true'] .filter-arrow { transform: rotate(var(--filter-arrow-open, 225deg)); }
@media (prefers-reduced-motion: reduce) {
  .filter-arrow { transition: none; }
}
</style>
