<template>
  <section v-if="view === 'intro'" class="paper" aria-label="作品简介">
    <h2>作品简介
      <button class="btn quiet sm head-action" type="button" :disabled="regenerating" @click="emit('regenerate', 'storyCore')">{{ regenerating ? '正在整理…' : '让 AI 重新整理' }}</button>
    </h2>
    <p class="muted">作品级资料，进入工作台后作为所有章节的共同上下文。</p>
    <div class="prose">
      <h4>一句话梗概</h4>
      <p>{{ introLogline }}</p>
    </div>
    <div class="summary-box"><b>核心冲突</b><br />{{ blueprint.storyCore.coreConflict || '核心冲突尚未整理，可让 AI 重新整理故事核心。' }}</div>
    <div class="prose">
      <h4>创作约束</h4>
      <dl class="dl">
        <dt>叙事风格</dt><dd>{{ blueprint.storyCore.narrativeStyle || '待补充' }}</dd>
        <dt>内容边界</dt><dd>{{ blueprint.storyCore.contentBoundary || '待补充' }}</dd>
        <dt>节奏</dt><dd>共 {{ planEpisodes }} 集，单集 {{ minutesText(minutes) }}，每集结尾留一个钩子。</dd>
      </dl>
    </div>
    <div class="row-actions">
      <button class="btn light" type="button" @click="emit('open-modal', { kind: 'story' })">查看完整故事核心</button>
    </div>
  </section>

  <template v-else-if="view === 'characters'">
    <div class="card-grid">
      <div v-for="character in blueprint.characters" :key="character.key" class="info-card">
        <CharacterAvatar class="thumb" :name="character.name" :color="character.color" :src="character.portraitUrl" />
        <div class="grow">
          <h3>{{ character.name }}</h3>
          <div class="role">{{ character.role || '身份待补充' }}</div>
          <div class="mini">目标：{{ character.goal || '待补充' }}　性格：{{ character.trait || '待补充' }}</div>
          <div class="card-foot"><button class="btn sm ghost" type="button" @click="emit('open-modal', { kind: 'character', key: character.key })">查看详细档案</button></div>
        </div>
      </div>
    </div>
    <div v-if="!blueprint.characters.length" class="empty">
      <div>
        <h3>作品还没有人物资料</h3>
        <p>可让 AI 重新整理主要人物，生成后会自动整理人物关系图。</p>
        <button class="btn light" type="button" :disabled="regenerating" @click="emit('regenerate', 'characters')">{{ regenerating ? '正在整理…' : '让 AI 重新整理' }}</button>
      </div>
    </div>
    <div class="rel-block">
      <div class="rel-head">
        <h3>人物关系</h3>
        <span>实线合作、虚线隐瞒 / 质疑；点击人物查看档案</span>
        <button class="btn light sm head-action" type="button" :disabled="regenerating" @click="emit('regenerate', 'relations')">{{ regenerating ? '正在整理…' : '让 AI 重新整理' }}</button>
      </div>
      <RelationBoard
        :characters="blueprint.characters"
        :edges="blueprint.relations"
        empty-text="暂无人物关系。资料确认页整理人物关系后，这里会显示作品级关系图。"
        @select="key => emit('open-modal', { kind: 'character', key })"
      />
    </div>
  </template>

  <div v-else-if="view === 'objects'" aria-label="物品信息">
    <div class="rel-head">
      <h3>关键物品</h3>
      <span>让 AI 梳理章节里新增的道具与物品状态；三视图与人物一致，点击可放大翻页查看。AI 生图每张消耗 50 积分（三视图共 150）。</span>
      <label v-if="imageStyles.length" class="style-pick">画风提示词组
        <select v-model.number="imageStyleId">
          <option :value="0">默认（系统提示词）</option>
          <option v-for="s in imageStyles" :key="s.styleId" :value="s.styleId">{{ s.styleName }}</option>
        </select>
      </label>
      <button class="btn light sm head-action" type="button" :disabled="regenerating" @click="emit('regenerate', 'items')">{{ regenerating ? '正在整理…' : '让 AI 重新整理' }}</button>
    </div>
    <div class="card-grid">
      <div v-for="item in blueprint.items" :key="item.key" class="item-card">
        <div class="item-art">
          <ThreeViewGlyph v-if="hasItemViews(item)" kind="item" :name="item.name" :icon="item.icon" :urls="itemViewUrls(item)" />
          <button v-else class="art-gen" type="button" :disabled="genBusy(genLockId('item', item.key))" @click="genItem(item)">
            <ItemGlyph :icon="item.icon" :name="item.name" />
            <span>{{ genBusy(genLockId('item', item.key)) ? '正在生成 ' + itemProgress(item.key) : '按描述生成三视图' }}</span>
          </button>
        </div>
        <div class="item-body">
          <div class="top"><span class="mark" aria-hidden="true">{{ itemIconText(item.icon) }}</span><h3>{{ item.name }}</h3></div>
          <p>{{ item.desc || '暂无物品描述。' }}</p>
          <div class="track">
            <span v-for="(point, index) in item.track" :key="index">第 {{ point.chapterNo || '?' }} 章 {{ point.event }}</span>
            <span v-if="!item.track.length" class="track-empty">{{ item.state || '尚未记录追踪轨迹' }}</span>
          </div>
          <div class="card-foot">
            <button class="btn sm ghost" type="button" @click="emit('open-modal', { kind: 'item', key: item.key })">查看详细档案</button>
            <template v-if="hasItemViews(item)">
              <button class="btn sm ghost" type="button" :disabled="genBusy(genLockId('item', item.key))" @click="genItem(item)">{{ genBusy(genLockId('item', item.key)) ? '生成中 ' + itemProgress(item.key) : '重新生成三视图' }}</button>
              <span class="redo-views">只重出
                <button v-for="view in ITEM_VIEWS" :key="view.key" class="btn sm ghost" type="button"
                        :disabled="genBusy(genLockId('item', item.key))"
                        @click="genItem(item, [view.key])">{{ view.label }}</button>
              </span>
            </template>
          </div>
        </div>
      </div>
      <div v-if="!blueprint.items.length" class="empty" style="grid-column: 1 / -1">
        <div>
          <h3>作品还没有物品资料</h3>
          <p>可让 AI 重新整理关键物品，生成后会进入创作台账，后续章节持续维护它们的状态。</p>
          <button class="btn light" type="button" :disabled="regenerating" @click="emit('regenerate', 'items')">{{ regenerating ? '正在整理…' : '让 AI 重新整理' }}</button>
        </div>
      </div>
    </div>
  </div>

  <section v-else class="paper" aria-label="作品大纲">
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
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import CharacterAvatar from '../../../components/blueprint/CharacterAvatar.vue'
import ItemGlyph from '../../../components/blueprint/ItemGlyph.vue'
import RelationBoard from '../../../components/blueprint/RelationBoard.vue'
import ThreeViewGlyph from '../../../components/blueprint/ThreeViewGlyph.vue'
import { minutesText } from '../../../utils/blueprint.js'
import { ITEM_VIEWS, itemViewUrls, genLockId, isAssetGenBusy, generateItemViews } from '../../../utils/assetImage.js'
import { loadImageStyles } from '../../../utils/imageStyles.js'

// 作品级四个只读视图（简介 / 人物 / 物品 / 大纲），工作台第三栏复用。
const props = defineProps({
  view: { type: String, default: 'intro' },
  blueprint: { type: Object, required: true },
  planEpisodes: { type: Number, default: 12 },
  minutes: { type: Number, default: 2 },
  regenerating: Boolean,
  canEdit: Boolean,
  // 大纲编辑：写入作品台账（outline 原文）与作品书名
  ledgerOutline: { type: String, default: '' },
  workTitle: { type: String, default: '' },
  saving: Boolean
})
const emit = defineEmits(['open-modal', 'regenerate', 'new-chapter', 'images', 'save-outline', 'request-save'])
const introLogline = computed(() => props.blueprint.storyCore.logline || props.blueprint.storyCore.summary || '暂无一句话梗概。')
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
watch(() => [props.ledgerOutline, props.workTitle, props.blueprint], applyOutlineSource, { immediate: true, deep: true })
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
// 保存由父级统一入口完成（书名 + 大纲一起落盘），这里只负责把当前表单交出去。
function saveOutlineAll() {
  if (!props.canEdit || props.saving) return
  const payload = outlinePayload()
  if (!payload.title) { ElMessage.warning('书名不能为空'); return }
  emit('save-outline', payload)
  emit('request-save')
}
const itemIconText = icon => ({ tape: '▤', radio: '◇', note: '▧', key: '⚿', mask: '◈' })[icon] || '◇'
const hasItemViews = item => ITEM_VIEWS.some(view => itemViewUrls(item)[view.key])
const itemViewState = reactive({})
const imageStyles = ref([])
const imageStyleId = ref(0)
// 与资料详情弹窗共用 assetImage 里的模块级互斥，两处按钮同时点也只扣一份钱。
const busyTick = ref(0)
const genBusy = id => (busyTick.value, isAssetGenBusy(id))
const bumpBusy = () => { busyTick.value += 1 }
onMounted(async () => {
  window.addEventListener('asset-image-busy', bumpBusy)
  imageStyles.value = await loadImageStyles()
})
onBeforeUnmount(() => window.removeEventListener('asset-image-busy', bumpBusy))
const itemProgress = key => `${ITEM_VIEWS.filter(view => itemViewState[`${key}:${view.key}`] === 'done').length}/${ITEM_VIEWS.length}`

/** 把已计费的视角立刻写回物品卡：失败时不整组丢弃。 */
function keepItemViews(item, urls) {
  if (!urls || !Object.keys(urls).length) return
  emit('images', { kind: 'item', key: item.key, patch: { threeViewUrls: { ...item.threeViewUrls, ...urls }, imageUrl: urls.front || item.imageUrl } })
}

async function genItem(item, only = null) {
  const lockId = genLockId('item', item.key)
  if (genBusy(lockId)) return
  for (const view of ITEM_VIEWS) if (!only || only.includes(view.key)) itemViewState[`${item.key}:${view.key}`] = ''
  try {
    const urls = await generateItemViews(item, {
      style: props.blueprint.storyCore?.narrativeStyle || '',
      styleId: imageStyleId.value,
      only,
      onProgress: (viewKey, state) => { itemViewState[`${item.key}:${viewKey}`] = state }
    })
    keepItemViews(item, urls)
  } catch (error) {
    keepItemViews(item, error?.partialUrls)
    ElMessage.error(error?.message || '物品三视图生成失败，请稍后重试')
  }
}
</script>
<style scoped>
.redo-views { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--ink-3, #6b6455); }
.style-pick { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: inherit; }
.style-pick select { padding: 4px 8px; border: 1px solid var(--line, #d8d3c8); border-radius: 8px; background: #fff; font: inherit; }
</style>
