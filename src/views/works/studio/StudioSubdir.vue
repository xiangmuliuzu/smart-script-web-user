<template>
  <aside class="subdir" aria-label="作品大纲目录">
    <h3>作品导航</h3>
    <button type="button" class="sub-item" :class="{ active: view === 'outline' }" @click="emit('navigate', 'outline')">
      <b aria-hidden="true">▤</b><span>作品大纲</span>
    </button>
    <button type="button" class="sub-item" :class="{ active: view === 'assets' }" @click="emit('navigate', 'assets')">
      <b aria-hidden="true">◎</b><span>资产信息<em>人物 / 物品</em></span>
    </button>
    <div class="sub-group">章节</div>
    <div
      v-for="row in chapterRows"
      :key="row.chapter.chapterNo"
      class="sub-item chapter-row"
      :class="{ active: view === 'chapter' && activeChapterNo === row.chapter.chapterNo }"
      role="button"
      tabindex="0"
      @click="emit('select-chapter', row.chapter.chapterNo)"
      @keydown.enter.prevent="emit('select-chapter', row.chapter.chapterNo)"
      @keydown.space.prevent="emit('select-chapter', row.chapter.chapterNo)"
    >
      <b aria-hidden="true">{{ String(row.chapter.chapterNo).padStart(2, '0') }}</b>
      <span>{{ row.chapter.chapterTitle || `第 ${row.chapter.chapterNo} 章` }}</span>
      <span class="ch-status" :aria-label="row.statusText">
        <i v-for="dot in row.dots" :key="dot.key" :class="{ on: dot.on }">{{ dot.label }}</i>
      </span>
      <button
        v-if="editable"
        type="button"
        class="ch-rename"
        :aria-label="`修改章节名称：${row.chapter.chapterTitle || `第 ${row.chapter.chapterNo} 章`}`"
        title="修改章节名称"
        @click.stop="emit('rename-chapter', row.chapter)"
      >✎</button>
    </div>
    <div v-if="!chapters.length" class="sub-empty">还没有章节。点「新建章节」，AI 会依据作品资料生成本章概要。</div>
    <div class="sub-nav-actions">
      <button type="button" class="sub-item sub-action" @click="emit('settings')">
        <b aria-hidden="true">⚙</b><span>作品设置</span>
      </button>
      <button type="button" class="sub-item sub-action sub-submit" :disabled="!editable || submitting || !chapters.length" @click="emit('submit')">
        <b aria-hidden="true">↑</b><span>{{ submitting ? '提交中…' : workStatus === 'published' ? '重新提交审核' : '提交审核' }}</span>
      </button>
    </div>
    <div v-if="generating" class="sub-generating" role="status">
      <span class="working"><span class="spinner" aria-hidden="true"></span>正在整理第 {{ generatingNo }} 章…</span>
      <p v-if="generatingPreview">{{ generatingPreview }}</p>
    </div>
    <button type="button" class="sub-new" :disabled="!editable || generating" @click="emit('new-chapter')">{{ generating ? '正在生成…' : '＋ 新建章节' }}</button>
  </aside>
</template>
<script setup>
import { computed } from 'vue'
import { chapterStatusDots } from '../../../utils/blueprint.js'

// 第二栏：作品导航（作品大纲 / 资产信息 / 作品设置 / 提交审核）+ 章节列表（概/文/镜三态灯）+ 新建章节。
const props = defineProps({
  chapters: { type: Array, default: () => [] },
  storyboards: { type: Array, default: () => [] },
  view: { type: String, default: 'outline' },
  activeChapterNo: { type: Number, default: 0 },
  editable: Boolean,
  workStatus: { type: String, default: '' },
  submitting: Boolean,
  generating: Boolean,
  generatingNo: { type: Number, default: 0 },
  generatingPreview: { type: String, default: '' }
})
const emit = defineEmits(['navigate', 'select-chapter', 'rename-chapter', 'new-chapter', 'settings', 'submit'])

const storyboardIndex = computed(() => {
  const byId = new Map()
  const byNo = new Map()
  const byTitle = new Map()
  for (const board of props.storyboards || []) {
    if (board?.chapterId != null) {
      const id = Number(board.chapterId)
      if (!byId.has(id)) byId.set(id, board)
    }
    if (board?.chapterNo != null) {
      const no = Number(board.chapterNo)
      if (!byNo.has(no)) byNo.set(no, board)
    }
    if (board?.chapterTitle && !byTitle.has(board.chapterTitle)) byTitle.set(board.chapterTitle, board)
  }
  return { byId, byNo, byTitle }
})

const chapterRows = computed(() => {
  const { byId, byNo, byTitle } = storyboardIndex.value
  return (props.chapters || []).map(chapter => {
    const board = (chapter?.chapterId != null && byId.get(Number(chapter.chapterId)))
      || byNo.get(Number(chapter?.chapterNo))
      || (chapter?.chapterTitle && byTitle.get(chapter.chapterTitle))
      || null
    const dots = chapterStatusDots(chapter, board)
    const statusText = dots.map(dot => `${dot.label}${dot.on ? '有' : '无'}`).join(' ')
    return { chapter, dots, statusText }
  })
})
</script>
