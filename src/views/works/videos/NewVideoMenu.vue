<template>
  <div ref="root" class="new-video">
    <button
      type="button"
      class="btn new-video-trigger"
      :class="{ sm: small }"
      :disabled="!canCreate"
      :aria-expanded="open"
      aria-haspopup="menu"
      @click="open = !open"
    >＋ 新建视频<span class="caret" aria-hidden="true">▾</span></button>
    <div v-if="open" class="new-video-menu" :class="{ side }" role="menu">
      <button type="button" role="menuitem" class="new-video-item" @click="choose('ai')">
        <b>AI 创作</b>
        <small>从剧本分镜生成视频</small>
      </button>
      <button type="button" role="menuitem" class="new-video-item" @click="choose('upload')">
        <b>自己上传</b>
        <small>上传本地成片，可关联章节</small>
      </button>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

const props = defineProps({
  workId: { type: [Number, String], default: null },
  canCreate: { type: Boolean, default: true },
  small: { type: Boolean, default: false },
  // 顶栏使用：菜单从按钮左侧弹出，避免向下展开时遮住下方内容区的按钮。
  side: { type: Boolean, default: false }
})
const router = useRouter()
const root = ref(null)
const open = ref(false)
function choose(mode) {
  open.value = false
  const query = { mode }
  if (props.workId) query.workId = props.workId
  router.push({ path: '/works/videos/create', query })
}
function onDocumentClick(event) {
  if (root.value && !root.value.contains(event.target)) open.value = false
}
function onKeydown(event) {
  if (event.key === 'Escape') open.value = false
}
onMounted(() => {
  document.addEventListener('click', onDocumentClick)
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
.new-video { position: relative; }
.new-video-trigger { white-space: nowrap; }
.new-video-trigger .caret { margin-left: 4px; font-size: 11px; opacity: .8; }
.new-video-menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 30; display: flex; flex-direction: column; width: 232px; padding: 6px; border: 1px solid var(--rule); border-radius: 10px; background: #fff; box-shadow: 0 12px 28px rgb(31 58 81 / 16%); }
.new-video-menu.side { top: 50%; right: calc(100% + 8px); transform: translateY(-50%); }
.new-video-item { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 0; border-radius: 8px; background: transparent; text-align: left; font: inherit; cursor: pointer; }
.new-video-item:hover { background: var(--paper-2); }
.new-video-item:focus-visible { outline: 2px solid var(--indigo); outline-offset: 1px; }
.new-video-item b { font-family: var(--serif); font-size: 14.5px; color: var(--ink); }
.new-video-item small { font-size: 12px; color: var(--ink-3); }
</style>
