<template>
  <WorkPager v-if="total" class="trade-record-pager" :class="{ 'trade-record-pager-compact': compact }" :page="page" :page-count="Math.ceil(total / pageSize)"
             :label="label" :disabled="pending" :controls-on-top="!compact" @update:page="$emit('update:page', $event)">
    <div class="trade-record-grid" :class="{ 'trade-record-grid-compact': compact }">
      <LoadState v-if="pending || error" class="trade-record-status" :pending="pending" :error="error" :retry="retry" />
      <slot v-else />
    </div>
  </WorkPager>
  <LoadState v-else :pending="pending" :error="error" :retry="retry" :empty="!pending && !error" :empty-text="emptyText">
    <slot name="empty" />
  </LoadState>
</template>

<script setup>
import LoadState from './LoadState.vue'
import WorkPager from './WorkPager.vue'

defineProps({ page: Number, pageSize: Number, total: Number, label: String, pending: Boolean, error: String, retry: Function, emptyText: String, compact: Boolean })
defineEmits(['update:page'])
</script>

<style scoped>
.trade-record-pager { --work-pager-row-height: 232px; --work-pager-row-gap: 12px; }
.trade-record-pager-compact { --work-pager-row-height: 164px; }
.trade-record-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-rows: minmax(var(--work-pager-row-height), auto);
  gap: var(--work-pager-row-gap);
}
.trade-record-grid-compact { grid-template-rows: repeat(3, var(--work-pager-row-height)); }
.trade-record-status { grid-column: 1 / -1; }
.trade-record-grid :slotted(:is(.order-card, .contract-card, .seal-card)) {
  margin: 0;
  min-width: 0;
  min-height: 0;
}
.trade-record-grid-compact :slotted(.seal-card) { overflow: auto; }
@media (max-width: 720px) {
  .trade-record-pager { --work-pager-row-height: 252px; }
  .trade-record-pager-compact { --work-pager-row-height: 180px; }
  .trade-record-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
