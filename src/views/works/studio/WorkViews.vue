<template>
  <section class="paper" aria-label="作品大纲">
    <h2>作品大纲
      <span class="head-actions">
        <button class="btn quiet sm" type="button" :disabled="!canEdit || saving" @click="emit('request-save')">{{ saving ? '保存中…' : '保存全书' }}</button>
        <button class="btn quiet sm" type="button" :disabled="regenerating" @click="emit('regenerate', 'outline')">{{ regenerating ? '正在整理…' : '让 AI 重新整理' }}</button>
      </span>
    </h2>
    <p class="muted">大纲可直接修改；保存后写入作品台账，AI 重新整理会覆盖这里的文本。</p>
    <div class="prose outline-editor">
      <label class="outline-field">
        <span class="outline-label">书名</span>
        <input v-model="outlineForm.title" type="text" maxlength="100" :disabled="!canEdit || saving" placeholder="作品书名" />
      </label>
      <label class="outline-field">
        <span class="outline-label">故事主线</span>
        <textarea v-model="outlineForm.mainline" rows="3" :disabled="!canEdit || saving" placeholder="一句话说清故事往哪里走、冲突是什么。" />
      </label>
      <div class="outline-acts">
        <div class="outline-acts-head"><span class="outline-label">三幕结构</span><small>每幕一行，格式：第一幕 · 集数：本幕概要</small></div>
        <textarea v-model="outlineForm.acts" rows="4" class="manuscript" :disabled="!canEdit || saving" placeholder="第一幕 · 1–4 集：发现留言，开始查父亲死因&#10;第二幕 · 5–8 集：被周家察觉，证据被毁&#10;第三幕 · 9–12 集：摊牌，选择放过或揭发" />
      </div>
      <label class="outline-field">
        <span class="outline-label">结尾悬念</span>
        <textarea v-model="outlineForm.endingHanger" rows="2" :disabled="!canEdit || saving" placeholder="结尾留什么钩子，给下一部或结局一个余味。" />
      </label>
    </div>
    <div class="summary-box">章节级概要不再在大纲阶段生成。点「新建章节」由 AI 依据作品资料生成下一章概要；点左侧章节打开创作页。</div>
    <div class="row-actions"><button class="btn light" type="button" :disabled="!canEdit" @click="emit('new-chapter')">＋ 新建章节</button></div>
  </section>
</template>
<script setup>
import { reactive, watch } from 'vue'

// 作品大纲编辑视图：写入作品台账（outline 原文）与作品书名。
const props = defineProps({
  blueprint: { type: Object, required: true },
  regenerating: Boolean,
  canEdit: Boolean,
  ledgerOutline: { type: String, default: '' },
  workTitle: { type: String, default: '' },
  saving: Boolean
})
const emit = defineEmits(['regenerate', 'new-chapter', 'save-outline', 'request-save'])
// 大纲编辑：台账原文优先（保留用户手改），没有时用蓝图派生值兜底。
const NL = String.fromCharCode(10)
const outlineForm = reactive({ title: '', mainline: '', acts: '', endingHanger: '' })
// 台账原文里有手写大纲时（含「故事主线/第X幕/结尾悬念」），以它为准还原表单，保证再次打开看到的是自己改过的版本。
function parseOutlineRaw(text) {
  const result = { mainline: '', acts: [], endingHanger: '' }
  const actLines = []
  for (const raw of String(text || '').split(NL)) {
    const line = raw.trim()
    if (!line) continue
    if (/^故事主线\s*[：:]/.test(line)) result.mainline = line.replace(/^故事主线\s*[：:]\s*/, '')
    else if (/^结尾悬念\s*[：:]/.test(line)) result.endingHanger = line.replace(/^结尾悬念\s*[：:]\s*/, '')
    else if (/^第\s*[一二三四五六七八九十]\s*幕/.test(line)) actLines.push(line)
  }
  return { ...result, acts: actLines.join(NL) }
}
function applyOutlineSource() {
  const raw = String(props.ledgerOutline || '').trim()
  const fromLedger = raw ? parseOutlineRaw(raw) : null
  const outline = props.blueprint.outline || {}
  outlineForm.title = props.workTitle || ''
  outlineForm.mainline = fromLedger?.mainline || outline.mainline || props.blueprint.storyCore?.logline || ''
  outlineForm.acts = fromLedger?.acts || (outline.acts || []).map(act => {
    const head = act.name + (act.range ? ' · ' + act.range : '')
    let summary = act.summary || ''
    if (act.beats?.length) summary += '；' + act.beats.join('；')
    return head + '：' + summary
  }).join(NL)
  outlineForm.endingHanger = fromLedger?.endingHanger || outline.endingHanger || ''
}
watch(() => [props.ledgerOutline, props.workTitle, props.blueprint?.outline, props.blueprint?.storyCore?.logline], applyOutlineSource, { immediate: true })
// 表单任何改动都上报草稿，避免用户在别处点保存时丢掉大纲。
watch(outlineForm, () => emit('save-outline', outlinePayload()), { deep: true })
function outlinePayload() {
  const lines = []
  if (outlineForm.mainline.trim()) lines.push('故事主线：' + outlineForm.mainline.trim())
  for (const line of outlineForm.acts.split(NL)) {
    const act = line.trim()
    if (act) lines.push(act)
  }
  if (outlineForm.endingHanger.trim()) lines.push('结尾悬念：' + outlineForm.endingHanger.trim())
  return { title: outlineForm.title.trim(), outline: lines.join(NL) }
}
</script>
