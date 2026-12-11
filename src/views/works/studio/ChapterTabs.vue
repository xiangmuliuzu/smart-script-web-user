<template>
  <section v-if="tab === 'summary'" class="paper fill" aria-label="本章内容概要">
    <h2>第 {{ chapter.chapterNo }} 章 · 内容概要</h2>
    <p class="muted">本章概要独立保存，生成正文与分镜时都会参考。</p>
    <div v-if="showAiSummary && meta.aiSummary" class="summary-box"><b>AI 已生成本章起稿概要</b><br />{{ meta.aiSummary }}</div>
    <label class="field-label" for="studio-summary">章节概要</label>
    <textarea
      id="studio-summary"
      class="manuscript"
      style="min-height: 180px; font-size: 15px"
      :value="chapter.summary"
      :readonly="!canEdit"
      maxlength="500"
      placeholder="写清本章从哪个动作接起、发生了什么、结尾留什么钩子；不超过 500 字。"
      @input="emit('update:summary', $event.target.value)"
    />
    <div class="row-actions chapter-actions">
      <span class="cost">{{ summaryWords }} / 500 字</span>
      <span class="trial-control">
        <span class="trial-label">开启试读</span>
        <el-switch :model-value="trial" :disabled="!canEdit || trialSaving || !trialAllowed" aria-label="开启本章试读" @change="value => emit('update:trial', value)" />
      </span>
      <button class="btn light" type="button" :disabled="!canEdit || saving" @click="emit('save', 'summary')">{{ saving ? '保存中…' : '保存概要' }}</button>
      <button class="btn ghost" type="button" @click="emit('goto', 'text')">去写章节文本 →</button>
    </div>
    <div v-if="trialAllowed" class="trial-bulk-line">
      <button class="trial-bulk" type="button" :disabled="!canEdit || trialSaving || bulkTrialBusy" @click="emit('bulk-trial')">{{ bulkTrialBusy ? '保存中…' : '一键试读 · 批量选择章节' }}</button>
    </div>
    <p v-if="!trialAllowed" class="cost trial-hint">作品审核通过后才能开启试读。</p>
  </section>

  <section v-else-if="tab === 'text'" class="paper fill" aria-label="本章章节文本">
    <div class="chapter-text-head">
      <div class="chapter-text-copy">
        <h2>章节文本</h2>
        <p class="muted">稿纸式编辑区，本章文本独立保存；可用 AI 创作生成或改写。</p>
      </div>
      <div class="save-drawer-root">
        <button
          ref="drawerTrigger"
          type="button"
          class="save-drawer-trigger"
          :class="{ on: drawerOpen, dirty: textDirty, saving }"
          :aria-label="drawerOpen ? '收起章节文本操作' : '更多章节文本操作'"
          :title="drawerOpen ? '收起' : '更多操作'"
          :aria-expanded="drawerOpen"
          aria-controls="chapter-text-save-drawer"
          @click="toggleDrawer"
        >
          <span v-if="saving" class="save-drawer-spinner" aria-hidden="true"></span>
          <svg v-else class="save-drawer-more" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle cx="3.2" cy="8" r="1.35" fill="currentColor" />
            <circle cx="8" cy="8" r="1.35" fill="currentColor" />
            <circle cx="12.8" cy="8" r="1.35" fill="currentColor" />
          </svg>
          <span v-if="!saving && textDirty" class="save-drawer-dot on" aria-hidden="true"></span>
        </button>
        <Transition name="save-drawer">
          <div
            v-if="drawerOpen"
            id="chapter-text-save-drawer"
            ref="drawerPanel"
            class="save-drawer"
            role="dialog"
            aria-label="保存章节文本"
          >
            <div class="save-drawer-head">
              <b>保存章节文本</b>
              <button type="button" class="save-drawer-close" aria-label="收起保存章节文本面板" @click="closeDrawer(true)">×</button>
            </div>
            <p class="save-drawer-status" role="status">
              <span class="dot" :class="{ dirty: textDirty }" aria-hidden="true"></span>{{ drawerStateText }}
            </p>
            <p class="save-drawer-words">正文约 {{ textWords }} 字</p>
            <button class="btn light save-drawer-save" type="button" :disabled="!canEdit || saving" @click="emit('save', 'text')">{{ saving ? '保存中…' : '保存章节文本' }}</button>
          </div>
        </Transition>
      </div>
    </div>
    <div class="editor-wrap">
      <ScriptEditor
        :model-value="chapter.content"
        :read-only="!canEdit"
        hide-title
        label="本章正文"
        ai-prompt-clickable
        @update:model-value="value => emit('update:text', value)"
        @ai-prompt-click="emit('ai-create')"
      />
    </div>
    <div class="row-actions chapter-actions">
      <button v-if="trialAllowed" class="trial-bulk" type="button" :disabled="!canEdit || bulkTrialBusy" @click="emit('bulk-trial')">{{ bulkTrialBusy ? '保存中…' : '一键试读 · 批量选择章节' }}</button>
      <slot name="ai-action" />
    </div>
  </section>

  <section v-else-if="tab === 'storyboard'" class="paper fill" aria-label="本章分镜">
    <h2>章节分镜</h2>
    <p class="muted">逐镜拆分，单镜可单独交给 AI 优化；也可以用下方整体编辑框直接改全章。</p>
    <div class="toolbar" role="toolbar" aria-label="分镜工具">
      <button type="button" :disabled="!canEdit" @click="insertShot('特写')">特写</button>
      <button type="button" :disabled="!canEdit" @click="insertShot('中景')">中景</button>
      <button type="button" :disabled="!canEdit" @click="insertShot('全景')">全景</button>
      <span class="sep" aria-hidden="true"></span>
      <button type="button" :disabled="!canEdit" @click="insertShot('缓慢推近')">缓慢推近</button>
      <button type="button" :disabled="!canEdit" @click="insertShot('固定机位')">固定机位</button>
      <button type="button" :disabled="!canEdit" @click="insertShot('跟拍')">跟拍</button>
      <span class="sep" aria-hidden="true"></span>
      <button type="button" :class="{ on: wholeEdit }" :aria-pressed="wholeEdit" @click="wholeEdit = !wholeEdit">{{ wholeEdit ? '收起整体编辑' : '整体编辑' }}</button>
      <span class="count">{{ shotRows.length }} 镜</span>
    </div>

    <div v-if="shotRows.length" class="shot-grid">
      <article v-for="shot in shotRows" :key="shot.no" class="shot-card">
        <header class="shot-head">
          <b class="shot-no">{{ String(shot.no).padStart(2, '0') }}</b>
          <span class="shot-meta">{{ shot.meta || '未标注景别 / 运镜' }}</span>
          <button class="btn sm ghost shot-ai" type="button" :disabled="!canEdit" @click="emit('optimize-shot', shot.no)">✦ AI 优化此镜</button>
        </header>
        <p class="shot-body">{{ shot.body || '（这一镜还没有内容）' }}</p>
      </article>
    </div>

    <div v-show="wholeEdit || !shotRows.length" class="storyboard-shell">
      <textarea
        ref="shotArea"
        class="manuscript"
        :value="chapter.storyboardContent"
        :readonly="!canEdit"
        @input="onStoryboardInput"
        @compositionstart="onStoryboardCompositionStart"
        @compositionend="onStoryboardCompositionEnd"
      />
      <div v-if="showStoryboardHint" class="first-draft-hint storyboard-hint">
        <p>还没有分镜。可以<button type="button" class="ai-prompt-link" :disabled="!canEdit" @click.stop="emit('ai-create')">让 AI 把本章拆成分镜</button>，或直接在整体编辑里逐行写。</p>
        <p>按镜头逐行写，例如：</p>
        <p>01 特写｜黑暗中，红色指示灯亮起。｜缓慢推近</p>
        <p>02 中景｜主角抬头看向门外。｜固定机位</p>
      </div>
    </div>
    <div class="row-actions chapter-actions">
      <span class="cost">保存后同步到本章分镜目录，等待平台审核。</span>
      <slot name="ai-action" />
      <button class="btn light" type="button" :disabled="!canEdit || saving" @click="emit('save', 'storyboard')">{{ saving ? '保存中…' : '保存分镜' }}</button>
    </div>
  </section>

  <section v-else-if="tab === 'assets'" class="paper" aria-label="本章资产信息">
    <h2>资产信息</h2>
    <p class="muted">本章出场的人物与物品、在章内的作用与本章变化；点击可查看完整人物档案。</p>
    <div class="asset-tabs" role="tablist" aria-label="本章资产分类">
      <button type="button" role="tab" :aria-selected="assetTab === 'characters'" :class="{ active: assetTab === 'characters' }" @click="assetTab = 'characters'">人物信息（{{ castRows.length }}）</button>
      <button type="button" role="tab" :aria-selected="assetTab === 'items'" :class="{ active: assetTab === 'items' }" @click="assetTab = 'items'">物品信息（{{ itemRows.length }}）</button>
    </div>

    <template v-if="assetTab === 'characters'">
      <div v-if="castRows.length" class="card-grid">
        <div v-for="row in castRows" :key="row.key" class="info-card">
          <CharacterAvatar class="thumb" :name="row.character.name" :color="row.character.color" :src="row.character.portraitUrl" />
          <div class="grow">
            <h3>{{ row.character.name }}</h3>
            <div class="role">{{ row.entry.role || row.character.role || '本章出场' }}</div>
            <div class="mini">本章变化：{{ row.entry.change || '本章暂未记录变化。' }}</div>
            <div v-if="characterMap.has(row.key)" class="card-foot"><button class="btn sm ghost" type="button" @click="emit('open-modal', { kind: 'character', key: row.key })">查看完整档案</button></div>
          </div>
        </div>
      </div>
      <div v-else class="empty">
        <div>
          <h3>本章还没有人物信息</h3>
          <p>可由 AI 依据本章概要与作品人物整理，也可以直接从作品人物资料里选用。</p>
          <div class="asset-pick-actions">
            <button class="btn light" type="button" :disabled="!canEdit || !pickableCharacters.length" @click="picker = 'characters'">从作品人物选用</button>
            <button class="btn quiet" type="button" @click="emit('view-work', 'characters')">查看作品人物信息</button>
          </div>
        </div>
      </div>
      <div v-if="pickableCharacters.length && castRows.length" class="asset-pick-actions asset-pick-inline">
        <button class="btn sm ghost" type="button" :disabled="!canEdit" @click="picker = 'characters'">＋ 从作品人物补充本章</button>
      </div>
    </template>

    <template v-else>
      <div v-if="itemRows.length" class="card-grid">
        <div v-for="row in itemRows" :key="row.key" class="info-card">
          <div class="thumb item-ico"><ItemGlyph :icon="row.item.icon" :name="row.item.name" /></div>
          <div class="grow">
            <h3>{{ row.item.name }}</h3>
            <div class="role">{{ row.entry.role || row.item.state || '本章出场' }}</div>
            <div class="mini">本章变化：{{ row.entry.change || '本章暂未记录变化。' }}</div>
          </div>
        </div>
      </div>
      <div v-else class="empty">
        <div>
          <h3>本章还没有物品信息</h3>
          <p>可由 AI 依据本章概要与作品物品整理，也可以直接从作品物品资料里选用。</p>
          <div class="asset-pick-actions">
            <button class="btn light" type="button" :disabled="!canEdit || !pickableItems.length" @click="picker = 'items'">从作品物品选用</button>
            <button class="btn quiet" type="button" @click="emit('view-work', 'objects')">查看作品物品信息</button>
          </div>
        </div>
      </div>
      <div class="row-actions">
        <button v-if="pickableItems.length" class="btn sm ghost" type="button" :disabled="!canEdit" @click="picker = 'items'">＋ 从作品物品选用本章</button>
        <button class="btn sm ghost" type="button" @click="emit('view-work', 'objects')">查看作品物品信息</button>
      </div>
    </template>
  </section>

  <section v-else class="paper" aria-label="本章人物关系">
    <h2>人物关系</h2>
    <p class="muted">人物以头像节点展示，连线表示本章关系；点击人物可查看档案。</p>
    <RelationBoard
      :characters="relationCharacters"
      :edges="meta.edges"
      empty-text="暂无本章关系，可在 AI 抽屉生成，或回到资料确认页重新整理作品级人物关系。"
      @select="key => emit('open-modal', { kind: 'character', key })"
    />
  </section>
  <Teleport to="body">
    <div v-if="picker" class="asset-pick-mask" role="dialog" aria-modal="true" :aria-label="picker === 'characters' ? '选用作品人物' : '选用作品物品'" @click.self="picker = ''">
      <div class="asset-pick-panel">
        <header>
          <h3>{{ picker === 'characters' ? '选用作品人物' : '选用作品物品' }}</h3>
          <button type="button" class="close" aria-label="关闭" @click="picker = ''">×</button>
        </header>
        <p class="asset-pick-hint">勾选后写入本章资料，只影响这一章的出场记录，不改作品级资产。</p>
        <div v-if="pickerOptions.length" class="asset-pick-list">
          <label v-for="option in pickerOptions" :key="option.key" class="asset-pick-row">
            <input v-model="picked" type="checkbox" :value="option.key" :disabled="pickerSaving" />
            <span class="asset-pick-name">{{ option.name }}</span>
            <small>{{ option.note }}</small>
          </label>
        </div>
        <p v-else class="asset-pick-empty">作品里还没有可选用的人物。可先在「资产信息」里补充，或让 AI 整理本章资料。</p>
        <div class="asset-pick-foot">
          <button type="button" class="btn quiet" :disabled="pickerSaving" @click="picker = ''">取消</button>
          <button type="button" class="btn" :disabled="pickerSaving || !picked.length" @click="confirmPick">{{ pickerSaving ? '保存中…' : `加入本章（${picked.length}）` }}</button>
        </div>
      </div>
    </div>
  </Teleport>

</template>
<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { parseStoryboardShotTexts } from '../../../utils/blueprint.js'
import ScriptEditor from '../../../components/ScriptEditor.vue'
import CharacterAvatar from '../../../components/blueprint/CharacterAvatar.vue'
import ItemGlyph from '../../../components/blueprint/ItemGlyph.vue'
import RelationBoard from '../../../components/blueprint/RelationBoard.vue'

// 章节级 6 个 Tab：概要 / 文本 / 分镜可编辑；人物 / 物品 / 关系只读引用 ChapterMeta。
const props = defineProps({
  tab: { type: String, default: 'summary' },
  chapter: { type: Object, required: true },
  meta: { type: Object, default: () => ({ cast: [], items: [], edges: [], aiSummary: '' }) },
  showAiSummary: { type: Boolean, default: false },
  blueprint: { type: Object, required: true },
  canEdit: Boolean,
  saving: Boolean,
  // 正文是否有未保存改动：供右上角保存抽屉显示状态点。
  textDirty: Boolean,
  // 试读开关：章节级设置，与章节数据一起保存口径（独立接口即时生效）。
  trial: { type: Boolean, default: false },
  trialSaving: Boolean,
  trialAllowed: { type: Boolean, default: false },
  // 一键试读弹窗保存中：批量操作期间禁用入口，避免重复提交。
  bulkTrialBusy: Boolean
})
const emit = defineEmits(['update:summary', 'update:text', 'update:storyboard', 'update:trial', 'bulk-trial', 'save', 'goto', 'open-modal', 'view-work', 'ai-create', 'optimize-shot', 'save-cast', 'save-items'])
/* ── 本章资产选用：章节资料还没生成（或不全）时，直接从作品级人物 / 物品里勾选 ── */
const picker = ref('')
const picked = ref([])
const pickerSaving = ref(false)
// 合并后资产信息页内部再分人物 / 物品两类。
const assetTab = ref('characters')
const castKeys = computed(() => new Set((props.meta.cast || []).map(entry => entry.key)))
const itemKeys = computed(() => new Set((props.meta.items || []).map(entry => entry.key)))
const pickableCharacters = computed(() => (props.blueprint.characters || []).filter(item => !castKeys.value.has(item.key)))
const pickableItems = computed(() => (props.blueprint.items || []).filter(item => !itemKeys.value.has(item.key)))
const pickerOptions = computed(() => (picker.value === 'characters' ? pickableCharacters.value : pickableItems.value)
  .map(item => ({ key: item.key, name: item.name, note: item.role || item.desc || item.owner || '' })))
watch(picker, value => { if (!value) return; picked.value = [] })
function confirmPick() {
  const keys = picked.value.slice()
  const source = picker.value === 'characters' ? props.blueprint.characters : props.blueprint.items
  const additions = keys.map(key => {
    const item = (source || []).find(entry => entry.key === key)
    return item ? { key, name: item.name || '', role: item.role || item.state || '', change: '' } : null
  }).filter(Boolean)
  if (!additions.length) return
  pickerSaving.value = true
  emit(picker.value === 'characters' ? 'save-cast' : 'save-items', {
    additions,
    done: () => { pickerSaving.value = false; picker.value = ''; picked.value = [] },
    fail: () => { pickerSaving.value = false }
  })
}

const shotArea = ref(null)

/* ── 正文右上角保存抽屉：紧贴按钮锚定，Escape / 点击外部收起 ── */
const drawerOpen = ref(false)
const drawerTrigger = ref(null)
const drawerPanel = ref(null)
const drawerStateText = computed(() => {
  if (props.saving) return '正在保存章节文本…'
  if (props.textDirty) return '有未保存的修改'
  return '当前文本已保存'
})
function toggleDrawer() { drawerOpen.value = !drawerOpen.value }
function closeDrawer(returnFocus = false) {
  if (!drawerOpen.value) return
  drawerOpen.value = false
  if (returnFocus) drawerTrigger.value?.focus()
}
function onDocumentPointer(event) {
  if (!drawerOpen.value) return
  const target = event.target
  if (drawerPanel.value?.contains(target) || drawerTrigger.value?.contains(target)) return
  drawerOpen.value = false
}
function onDocumentKeydown(event) {
  if (!drawerOpen.value || event.key !== 'Escape') return
  event.stopPropagation()
  closeDrawer(true)
}
// 抽屉只在章节文本页有意义：切走 Tab 时自动收起。
watch(() => props.tab, nextTab => { if (nextTab !== 'text') drawerOpen.value = false })
watch(drawerOpen, async open => {
  if (open) {
    await nextTick()
    if (!drawerOpen.value) return
    drawerPanel.value?.querySelector('.save-drawer-save')?.focus()
    document.addEventListener('pointerdown', onDocumentPointer, true)
    document.addEventListener('keydown', onDocumentKeydown, true)
  } else {
    document.removeEventListener('pointerdown', onDocumentPointer, true)
    document.removeEventListener('keydown', onDocumentKeydown, true)
  }
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointer, true)
  document.removeEventListener('keydown', onDocumentKeydown, true)
})

const characterMap = computed(() => new Map(props.blueprint.characters.map(character => [character.key, character])))
const itemMap = computed(() => new Map(props.blueprint.items.map(item => [item.key, item])))
const castRows = computed(() => (props.meta.cast || []).map(entry => ({ key: entry.key, entry, character: characterMap.value.get(entry.key) || entry })).filter(row => row.character.name))
const itemRows = computed(() => (props.meta.items || []).map(entry => ({ key: entry.key, entry, item: itemMap.value.get(entry.key) || entry })).filter(row => row.item.name))
const relationCharacters = computed(() => {
  const keys = new Set((props.meta.edges || []).flatMap(edge => [edge.a, edge.b]))
  const characters = castRows.value.map(row => row.character)
  const list = characters.filter(character => keys.has(character.key))
  return list.length ? list : characters
})
const summaryWords = computed(() => String(props.chapter.summary || '').replace(/\s/g, '').length)
const textWords = computed(() => String(props.chapter.plainText || '').replace(/\s/g, '').length)
const wholeEdit = ref(false)
// 分镜拆分：只按镜号切分（表头与景别/运镜/时长等字段行归属当前镜头，不再逐行成镜）。
// 行内「｜」的景别/运镜/时长段归入 meta，其余段是画面内容。
const shotRows = computed(() => parseStoryboardShotTexts(props.chapter.storyboardContent || '').map((text, index) => {
  const cells = text.split('｜').map(cell => cell.trim()).filter(Boolean)
  const metas = []
  const body = []
  for (const cell of cells) {
    if (/^(景别|运镜|镜头运动|拍摄手法|时长)[：:]/.test(cell)) metas.push(cell)
    else if (!metas.length && !body.length && cell.length <= 12 && /特写|近景|中景|全景|远景|大特写/.test(cell)) metas.push(cell)
    else body.push(cell)
  }
  return { no: index + 1, meta: metas.join(' '), body: body.join(' · ') }
}))
const shotLines = computed(() => shotRows.value.length)

// 分镜空白提示：DOM 提示层替代原生 placeholder，仅提示语里的 AI 按钮可点；
// 中文输入法组合态时先隐藏，组合结束再按实际内容恢复。
const shotComposing = ref(false)
const shotBlank = ref(!String(props.chapter.storyboardContent || '').trim())
const showStoryboardHint = computed(() => shotBlank.value && !shotComposing.value)
function onStoryboardInput(event) {
  shotBlank.value = !event.target.value.trim()
  emit('update:storyboard', event.target.value)
}
function onStoryboardCompositionStart() { shotComposing.value = true }
function onStoryboardCompositionEnd() {
  shotComposing.value = false
  shotBlank.value = !String(shotArea.value?.value || '').trim()
}
// 切换章节时同步空白态，避免沿用上一章的分镜提示。
watch(() => props.chapter.storyboardContent, value => {
  if (!shotComposing.value) shotBlank.value = !String(value || '').trim()
})

// 分镜工具栏：在光标处补一个镜头骨架，保持纯文本编辑。
function insertShot(token) {
  if (!props.canEdit) return
  const area = shotArea.value
  const current = props.chapter.storyboardContent || ''
  const line = /^\d/.test(token) ? token : `${token}｜画面｜运镜`
  const nextNo = String(current.split('\n').filter(line => line.trim()).length + 1).padStart(2, '0')
  const text = `${current}${current && !current.endsWith('\n') ? '\n' : ''}${nextNo} ${line}`
  shotBlank.value = false
  emit('update:storyboard', text)
  requestAnimationFrame(() => { if (area) { area.focus(); area.selectionStart = area.selectionEnd = area.value.length } })
}
</script>
