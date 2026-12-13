<template>
  <div ref="root" class="new-video">
    <button
      ref="trigger"
      type="button"
      class="btn new-video-trigger"
      :class="{ sm: small }"
      :disabled="!canCreate"
      :aria-expanded="open"
      aria-haspopup="menu"
      @click="toggle"
    >＋ 新建视频<span class="caret" aria-hidden="true">▾</span></button>
    <Teleport to="body">
      <div v-if="open" ref="menu" class="new-video-menu" :style="menuStyle" role="menu">
        <button type="button" role="menuitem" class="new-video-item" @click="choose('ai')">
          <b>AI 创作</b>
          <small>从剧本分镜生成视频</small>
        </button>
        <button type="button" role="menuitem" class="new-video-item" @click="choose('upload')">
          <b>自己上传</b>
          <small>上传本地成片，可关联章节</small>
        </button>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  workId: { type: [Number, String], default: null },
  canCreate: { type: Boolean, default: true },
  small: { type: Boolean, default: false }
})
const router = useRouter()
const root = ref(null)
const trigger = ref(null)
const menu = ref(null)
const open = ref(false)
const menuStyle = ref({})

// 菜单挂到 body 上按视口定位：位置受限时才不会压住同一行的其他按钮，也不会被卡片裁掉。
const GAP = 6
const EDGE = 8
const MENU_WIDTH = 232
function place() {
  const anchor = trigger.value?.getBoundingClientRect()
  if (!anchor) return
  const width = menu.value?.offsetWidth || MENU_WIDTH
  const height = menu.value?.offsetHeight || 112
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  let left = anchor.right - width
  if (left < EDGE) left = anchor.left
  left = Math.min(Math.max(left, EDGE), viewportWidth - width - EDGE)
  let top = anchor.bottom + GAP
  if (top + height > viewportHeight - EDGE) top = anchor.top - height - GAP
  top = Math.min(Math.max(top, EDGE), Math.max(EDGE, viewportHeight - height - EDGE))
  menuStyle.value = { left: `${Math.round(left)}px`, top: `${Math.round(top)}px` }
}
async function toggle() {
  if (!props.canCreate) return
  open.value = !open.value
  if (open.value) {
    await nextTick()
    place()
  }
}
function choose(mode) {
  open.value = false
  const query = { mode }
  if (props.workId) query.workId = props.workId
  router.push({ path: '/works/videos/create', query })
}
function onDocumentClick(event) {
  if (root.value?.contains(event.target) || menu.value?.contains(event.target)) return
  open.value = false
}
function onKeydown(event) {
  if (event.key === 'Escape') open.value = false
}
function onViewportChange() {
  if (open.value) place()
}
function bindGlobalListeners() {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
  window.addEventListener('resize', onViewportChange)
  window.addEventListener('scroll', onViewportChange, true)
}
function unbindGlobalListeners() {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
}
watch(open, value => {
  if (value) bindGlobalListeners()
  else unbindGlobalListeners()
})
onBeforeUnmount(unbindGlobalListeners)
</script>

<style scoped>
.new-video { position: relative; display: inline-flex; }
.new-video-trigger { white-space: nowrap; }
.new-video-trigger .caret { margin-left: 4px; font-size: 11px; opacity: .8; }
.new-video-menu { position: fixed; z-index: 90; display: flex; flex-direction: column; width: 232px; max-height: calc(100vh - 16px); overflow: auto; padding: 6px; border: 1px solid var(--rule); border-radius: 10px; background: #fff; box-shadow: 0 12px 28px rgb(31 58 81 / 16%); }
.new-video-item { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 0; border-radius: 8px; background: transparent; text-align: left; font: inherit; cursor: pointer; }
.new-video-item:hover { background: var(--paper-2); }
.new-video-item:focus-visible { outline: 2px solid var(--indigo); outline-offset: 1px; }
.new-video-item b { font-family: var(--serif); font-size: 14.5px; color: var(--ink); }
.new-video-item small { font-size: 12px; color: var(--ink-3); }
</style>
