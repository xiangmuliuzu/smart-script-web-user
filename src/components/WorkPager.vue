<template>
  <div class="work-pager">
    <slot name="before-grid" />
    <div v-if="controlsOnTop && $slots.default && pageCount > 1" ref="topControls" class="work-page-top-controls">
      <el-pagination class="work-page-numbers" :aria-label="label + '分页'" :current-page="page" :page-count="pageCount" :disabled="disabled" :pager-count="5" layout="prev, pager, next" @update:current-page="go" />
    </div>
    <div v-if="$slots.default" ref="frame" class="work-pager-frame" :class="{ 'work-pager-frame-full': controlsOnTop }" :aria-busy="disabled">
      <button v-if="!controlsOnTop" type="button" class="page-arrow" :aria-label="'上一页' + label" :disabled="disabled || page <= 1" @click="go(page - 1)"><el-icon><ArrowLeft /></el-icon></button>
      <div class="work-page-stage">
        <Transition :name="direction" @before-leave="hidePrevious">
          <div :key="page" class="work-page-content"><slot /></div>
        </Transition>
      </div>
      <button v-if="!controlsOnTop" type="button" class="page-arrow" :aria-label="'下一页' + label" :disabled="disabled || page >= pageCount" @click="go(page + 1)"><el-icon><ArrowRight /></el-icon></button>
    </div>
    <el-pagination v-if="!controlsOnTop && pageCount > 1" class="work-page-numbers" :aria-label="label + '分页'" :current-page="page" :page-count="pageCount" :disabled="disabled" :pager-count="5" layout="prev, pager, next" @update:current-page="go" />
  </div>
</template>

<script setup>
import { nextTick, ref } from 'vue'
import { ArrowLeft, ArrowRight } from '@element-plus/icons-vue'

const props = defineProps({
  page: { type: Number, required: true },
  pageCount: { type: Number, required: true },
  label: { type: String, default: '作品' },
  controlsOnTop: Boolean,
  disabled: Boolean
})
const emit = defineEmits(['update:page'])
const direction = ref('page-forward')
const frame = ref(null)
const topControls = ref(null)

async function go(target) {
  if (props.disabled || target < 1 || target > props.pageCount || target === props.page) return
  direction.value = target > props.page ? 'page-forward' : 'page-back'
  emit('update:page', target)
  await nextTick()
  const scrollTarget = topControls.value || frame.value
  if (scrollTarget?.getBoundingClientRect().top < 100) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    scrollTarget.scrollIntoView({ block: 'start', behavior: reduced ? 'instant' : 'smooth' })
  }
}

function hidePrevious(element) {
  element.inert = true
}
</script>

<style scoped>
.work-pager-frame { display: grid; grid-template-columns: 26px minmax(0, 1fr) 26px; gap: 8px; align-items: center; scroll-margin-top: 72px; }
.work-pager-frame.work-pager-frame-full { grid-template-columns: minmax(0, 1fr); }
.page-arrow { display: grid; place-items: center; height: 32px; padding: 0; border: 1px solid var(--rule, var(--line)); border-radius: 8px; background: transparent; color: var(--indigo, var(--brand)); cursor: pointer; }
.page-arrow:hover:not(:disabled) { background: var(--indigo-wash, var(--brandsoft)); }
.page-arrow:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
.work-page-stage { display: grid; min-width: 0; min-height: calc(3 * var(--work-pager-row-height, 222px) + 2 * var(--work-pager-row-gap, 16px)); overflow: clip; overflow-clip-margin: 5px; }
.work-pager-frame-full .work-page-stage { min-height: 0; }
.work-page-content { grid-area: 1 / 1; min-width: 0; align-self: start; }
.work-page-numbers { justify-content: center; margin-top: 14px; --el-pagination-button-bg-color: transparent; --el-pagination-hover-color: var(--indigo, var(--brand)); }
.work-page-top-controls { margin-bottom: 14px; scroll-margin-top: 72px; }
.work-page-top-controls .work-page-numbers { margin-top: 0; }
.work-page-numbers :deep(.el-pager li) { color: var(--ink-2, var(--muted)); }
.work-page-numbers :deep(.el-pager li.is-active) { background: var(--indigo, var(--brand)); color: #fff; border-radius: 7px; font-weight: 700; }
.work-page-numbers :deep(.btn-prev), .work-page-numbers :deep(.btn-next) { color: var(--ink-2, var(--muted)); }
.work-page-numbers :deep(.btn-prev:disabled), .work-page-numbers :deep(.btn-next:disabled) { color: var(--el-text-color-placeholder); }
.page-forward-enter-active, .page-forward-leave-active,
.page-back-enter-active, .page-back-leave-active { transition: opacity .18s ease, transform .22s ease-out; }
.page-forward-leave-active, .page-back-leave-active { pointer-events: none; }
.page-forward-enter-from, .page-back-leave-to { opacity: 0; transform: translateX(14px); }
.page-back-enter-from, .page-forward-leave-to { opacity: 0; transform: translateX(-14px); }
@media (max-width: 620px) {
  .work-pager-frame { grid-template-columns: 23px minmax(0, 1fr) 23px; gap: 4px; }
}
@media (prefers-reduced-motion: reduce) {
  .page-forward-enter-active, .page-forward-leave-active,
  .page-back-enter-active, .page-back-leave-active { transition: none; }
}
</style>
