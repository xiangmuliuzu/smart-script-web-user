<template>
  <Teleport v-if="target" :to="target">
    <div class="rights-controls">
      <details class="rights-filters">
        <summary>筛选 / 搜索</summary>
        <div class="filter-fields"><slot /></div>
      </details>
      <slot name="actions" />
    </div>
  </Teleport>
</template>

<script setup>
import { inject } from 'vue'

const target = inject('rightsToolbar')
</script>

<style scoped>
.rights-controls { display: flex; align-items: center; gap: 12px; padding-block: 5px; }
.rights-filters { position: relative; flex: 1; min-width: 0; container-type: inline-size; }
.rights-filters summary { width: fit-content; padding: 5px 0; color: var(--indigo); font-size: 13px; cursor: pointer; white-space: nowrap; }
.filter-fields {
  position: absolute;
  z-index: 9;
  top: calc(100% + 4px);
  left: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: min(520px, 85vw);
  padding: 10px;
  border: 1px solid var(--rule);
  border-radius: var(--card-radius);
  background: var(--paper-2);
  box-shadow: 0 8px 20px rgb(31 58 81 / 12%);
}
.filter-fields :slotted(.toolbar-control) {
  box-sizing: border-box;
  height: 32px;
  min-width: 0;
  max-width: 100%;
  margin: 0;
  padding: 0 8px;
  border: 1px solid var(--rule-2);
  border-radius: var(--radius);
  background: var(--paper-2);
  color: var(--ink);
  font-size: 13px;
}
.filter-fields :slotted(select) { width: 128px; }
.filter-fields :slotted(input) { flex: 1 1 165px; width: 165px; }
.filter-fields :slotted(.toolbar-btn) { height: 32px; white-space: nowrap; }
@container (min-width: 465px) {
  .filter-fields {
    inset: 50% auto auto 100px;
    width: min(420px, calc(100% - 100px));
    max-width: none;
    transform: translateY(-50%);
    flex-wrap: nowrap;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
  }
}
</style>
