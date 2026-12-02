<template>
  <Teleport v-if="inline || target" :to="target || 'body'" :disabled="inline">
    <div class="rights-controls" :class="{ 'header-filters': inline || inHeader }">
      <div class="rights-filters" :class="{ 'is-open': open }">
        <FilterToggle :expanded="open" :controls="fieldsId" @click="open = !open" />
        <div v-show="inline || inHeader || open" :id="fieldsId" class="filter-reveal" :inert="!open">
          <div class="filter-clip"><div class="filter-fields"><slot /></div></div>
        </div>
      </div>
      <slot name="actions" />
    </div>
  </Teleport>
</template>

<script setup>
import { inject, ref, useId } from 'vue'
import FilterToggle from '../../components/FilterToggle.vue'

const props = defineProps({ inline: Boolean, defaultOpen: Boolean })
const target = inject('rightsToolbar', null)
const inHeader = inject('rightsToolbarInHeader', false)
const open = ref(props.defaultOpen)
const fieldsId = useId()
</script>

<style scoped>
.rights-controls { display: flex; align-items: center; gap: 12px; padding-block: 5px; }
.rights-filters { position: relative; flex: 1; min-width: 0; container-type: inline-size; }
.filter-fields {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.rights-controls:not(.header-filters) :is(.filter-reveal, .filter-clip) { display: contents; }
.rights-controls:not(.header-filters) .filter-fields {
  position: absolute;
  z-index: 9;
  top: calc(100% + 4px);
  left: 0;
  width: max-content;
  max-width: min(520px, 85vw);
  padding: 10px;
  border: 1px solid var(--rule);
  border-radius: var(--card-radius);
  background: var(--paper-2);
  box-shadow: 0 8px 20px rgb(31 58 81 / 12%);
}
.header-filters, .header-filters .rights-filters {
  display: flex;
  justify-content: flex-end;
  align-items: flex-end;
  min-width: 0;
  padding: 0;
}
.header-filters { gap: 12px; }
.header-filters:has(> .btn) { --filter-side-space: 125px; }
.header-filters > .btn { flex: none; white-space: nowrap; }
.header-filters .rights-filters { flex: 0 1 auto; container-type: normal; }
.header-filters .filter-reveal {
  display: grid;
  grid-template-columns: 0fr;
  min-width: 0;
  opacity: 0;
  transition: grid-template-columns 240ms ease, opacity 180ms ease;
}
.header-filters .is-open .filter-reveal { grid-template-columns: 1fr; opacity: 1; }
.header-filters .filter-clip { min-width: 0; min-height: 0; overflow: hidden; }
.header-filters .filter-fields { width: max-content; max-width: max(0px, calc(100cqw - var(--filter-side-space, 32px))); justify-content: flex-end; padding: 4px 4px 4px 12px; }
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
.filter-fields :slotted(select.toolbar-control) { width: 128px; }
.filter-fields :slotted(input.toolbar-control) { flex: 1 1 165px; width: 165px; }
.filter-fields :slotted(.toolbar-btn) { height: 32px; white-space: nowrap; }
@container (min-width: 465px) {
  .rights-controls:not(.header-filters) .filter-fields {
    inset: 50% auto auto 44px;
    width: min(420px, calc(100% - 44px));
    max-width: none;
    transform: translateY(-50%);
    flex-wrap: nowrap;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
  }
}
@media (max-width: 1180px) {
  .header-filters, .header-filters .rights-filters { align-items: flex-start; }
  .header-filters .filter-reveal { grid-template-rows: 0fr; }
  .header-filters .is-open .filter-reveal { grid-template-rows: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .header-filters .filter-reveal { transition: none; }
}
</style>
