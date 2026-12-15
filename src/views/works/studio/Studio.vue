<template>
  <section class="v3-scope" aria-label="创作工作台">
    <LoadState v-if="loading" pending loading-text="正在打开作品…" />
    <div v-else-if="loadError" class="page">
      <LoadState :error="loadError" :retry="load" />
      <div class="row-actions"><button type="button" class="back-icon-btn" aria-label="返回工作台" title="返回工作台" @click="goWorks"><el-icon aria-hidden="true"><Back /></el-icon></button></div>
    </div>
    <section
      v-else
      class="workbench has-subdir"
      :aria-busy="saving || creatingChapter"
    >
      <div v-if="pendingMediaSync.length" class="media-sync-bar" role="status">
        <span>{{ pendingMediaSync.length }} 条生成图资料没写进云端（图片已扣过积分，不会重复扣费）。</span>
        <button class="btn sm" type="button" :disabled="retryingMedia" @click="retryMediaSync">{{ retryingMedia ? '正在重试…' : '重试写入' }}</button>
      </div>
      <StudioSubdir
        :chapters="chapters"
        :storyboards="storyboards"
        :view="assetsVisible ? 'assets' : activeView"
        :active-chapter-no="chapterNo"
        :editable="editable"
        :work-status="work?.status || ''"
        :submitting="submitting"
        :generating="creatingChapter"
        :generating-no="generatingNo"
        :generating-preview="generatingPreview"
        @navigate="navigate"
        @select-chapter="selectChapter"
        @rename-chapter="renameChapterPrompt"
        @new-chapter="newChapter"
        @settings="settingsVisible = true"
        @submit="submitWork"
      />

      <section class="studio">
        <div class="studio-main">
          <div class="studio-toolbar">
            <!-- 左上角返回：回到该作品的作品详情页（上一级） -->
            <button type="button" class="back-icon-btn studio-back" aria-label="返回作品详情" title="返回作品详情" @click="backToDetail"><el-icon aria-hidden="true"><Back /></el-icon></button>
            <span class="studio-toolbar-title">{{ work?.title ? '《' + work.title + '》' : '' }}</span>
            <span class="studio-toolbar-actions">
              <button type="button" class="btn quiet sm" :disabled="!editable" @click="settingsVisible = true">作品设置</button>
              <button type="button" class="btn quiet sm danger" @click="confirmDeleteWork">删除作品</button>
            </span>
          </div>
          <header v-if="viewTabs.length" class="studio-head">
            <div class="tab-row">
              <div class="view-tabs" role="tablist" aria-label="章节视图">
                <button
                  v-for="tabItem in viewTabs"
                  :key="tabItem.key"
                  type="button"
                  role="tab"
                  :aria-selected="tab === tabItem.key"
                  :class="{ active: tab === tabItem.key }"
                  @click="setTab(tabItem.key)"
                >{{ tabItem.label }}</button>
              </div>
              <div class="tab-actions">
                <button v-if="metaTab && currentChapter && editing" class="btn quiet sm" type="button"
                  :disabled="saving || creatingChapter || organizingMeta" @click="organizeChapterMeta">
                  {{ organizingMeta ? '正在整理…' : 'AI 整理本章资料' }}
                </button>
              </div>
            </div>
          </header>
          <div v-if="genVisible" class="gen-panel" role="status" aria-live="polite">
            <div class="gen-head">
              <b>AI 批量生成</b>
              <span class="gen-count">{{ genJob.doneCount || 0 }} / {{ genJob.total || 0 }} 集</span>
              <span class="gen-pct">{{ genPercent }}%</span>
              <span class="spacer"></span>
              <button v-if="genRunning" class="btn quiet sm" type="button" @click="cancelGen">取消生成</button>
              <button v-else-if="genResumable" class="btn sm" type="button" @click="resumeGen">继续生成</button>
            </div>
            <div class="gen-bar" aria-hidden="true"><span :style="{ width: genPercent + '%' }"></span></div>
            <p v-if="genJob.lastError" class="gen-note bad">{{ genJob.lastError }}</p>
            <p v-else class="gen-note">{{ genStatusText }}</p>
          </div>
          <div v-if="!editing" class="freeze-bar" role="status">
            {{ reviewing ? '作品审核中，当前为只读状态；审核结束后可继续编辑。' : '当前账号暂无编辑权限，仅可查看作品资料。' }}
          </div>
          <div class="studio-body">
            <div v-if="metaTab && metaError" class="note warn" role="status">
              {{ metaError }} <button class="btn sm quiet" type="button" @click="refreshChapterMeta">重新读取</button>
            </div>
            <section v-if="!isChapterView" class="work-outline">
              <header class="asset-head">
                <div>
                  <h2>作品大纲</h2>
                  <p class="muted">作品级资料：大纲总览、人物与物品。人物和物品统一归入「资产信息」，可直接切换查看与修改。</p>
                </div>
                <div class="view-tabs" role="tablist" aria-label="作品资料视图">
                  <button type="button" role="tab" :aria-selected="activeView === 'outline'" :class="{ active: activeView === 'outline' }" @click="navigate('outline')">大纲总览</button>
                  <button type="button" role="tab" :aria-selected="assetsVisible" @click="openAssets()">资产信息</button>
                </div>
              </header>

              <WorkViews
                :blueprint="blueprint"
                :regenerating="Boolean(regenerating)"
                :can-edit="editable"
                :ledger-outline="ledger.outline"
                :work-title="work?.title || ''"
                :saving="saving"
                @regenerate="regenerate"
                @new-chapter="newChapter"
                @save-outline="acceptOutlineDraft"
                @request-save="saveNow"
              />
            </section>
            <LoadState
              v-else-if="currentChapter && tab === 'text' && !currentChapter.contentLoaded"
              :pending="!currentChapter.contentError" :error="currentChapter.contentError"
              :retry="() => loadChapterContent(currentChapter)" loading-text="正在加载章节正文…"
            />
            <LoadState
              v-else-if="currentChapter?.chapterId && tab === 'storyboard' && !currentChapter.storyboardLoaded"
              :pending="!currentChapter.storyboardError" :error="currentChapter.storyboardError"
              :retry="() => loadChapterStoryboard(currentChapter)" loading-text="正在加载本章分镜…"
            />
            <ChapterTabs
              v-else-if="currentChapter"
              :tab="tab"
              :chapter="currentChapter"
              :meta="currentMeta"
              :show-ai-summary="showAiSummaryHint"
              :blueprint="blueprint"
              :can-edit="editing"
              :saving="saving"
              :text-dirty="dirty.text"
              :trial="currentChapter.isFree === '1'"
              :trial-saving="trialSaving && trialSaving === currentChapter.chapterId"
              :trial-allowed="trialAllowed"
              :bulk-trial-busy="bulkTrialBusy"
              :shot-videos="currentShotVideos"
              @update:trial="value => toggleTrial(value)"
              @bulk-trial="openBulkTrial"
              @update:summary="updateSummary"
              @update:text="updateText"
              @update:storyboard="updateStoryboard"
              @save="saveNow"
              @goto="setTab"
              @open-modal="openModal"
              @view-work="openAssets"
              @ai-create="openAiCreate"
              @optimize-shot="optimizeShot"
              @video-shot="makeShotVideo"
              @video-batch="batchShotVideos"
              @save-cast="option => pickChapterAssets('cast', option)"
              @save-items="option => pickChapterAssets('items', option)"
            >
              <template #ai-action>
                <button
                  v-if="aiAvailable"
                  class="ai-trigger"
                  :class="{ on: aiOpen }"
                  type="button"
                  :aria-pressed="aiOpen"
                  @click="aiOpen = !aiOpen"
                >✦ {{ aiOpen ? '收起 AI 创作' : '打开 AI 创作' }}</button>
              </template>
            </ChapterTabs>
            <div v-else class="empty">
              <div>
                <h3>还没有章节</h3>
                <p>{{ editable ? '点「＋ 新建章节」，AI 会依据作品资料生成本章概要。' : '作品还没有章节。' }}</p>
                <button v-if="editable" class="btn light" type="button" :disabled="creatingChapter" @click="newChapter">{{ creatingChapter ? '正在生成…' : '＋ 新建章节' }}</button>
              </div>
            </div>
          </div>
          <footer class="studio-foot" aria-live="polite">
            <span class="save-state">
              <span class="dot" :class="footDot" aria-hidden="true"></span>{{ footSaveText }}
            </span>
            <span>{{ footInfo }}</span>
          </footer>
        </div>

        <AiDrawer
          v-if="aiMounted"
          v-model="aiOpen"
          :mode="aiMode"
          :work="work"
          :blueprint="blueprint"
          :chapter="currentChapter"
          :ledger="ledger"
          :prev-chapter="prevChapter"
          :chapter-no="chapterNo"
          :can-edit="editable"
          :current-content="currentChapter?.plainText || ''"
          :shots="shotOptions"
          :shot-no="aiShotNo"
          :quota="effectiveQuota"
          @apply="applyAi"
          @used="onAiUsed"
          @recharge="openPanel?.('recharge')"
        />
      </section>
    </section>

    <BlueprintDetailModal
      v-if="modalMounted"
      v-model="modalOpen"
      :kind="modalKind"
      :blueprint="blueprint"
      :focus-key="modalKey"
      :busy="Boolean(regenerating)"
      :show-regen="Boolean(blueprintSessionId && editable)"
      @focus="openModal"
      @regenerate="instruction => regenerate(modalSection, instruction, modalKey)"
      @images="applyGenImages"
    />

    <PortalLayer v-model="assetsVisible" wide title="资产信息">
      <div class="asset-drawer">
        <p class="muted asset-drawer-note">作品级人物与物品资产。点「修改档案」编辑文本，点「管理图片」生成或替换三视图（证件照随正面图自动裁剪）。</p>
        <div class="asset-tabs" role="tablist" aria-label="资产分类">
          <button type="button" role="tab" :aria-selected="assetTab === 'characters'" :class="{ active: assetTab === 'characters' }" @click="assetTab = 'characters'">人物信息</button>
          <button type="button" role="tab" :aria-selected="assetTab === 'items'" :class="{ active: assetTab === 'items' }" @click="assetTab = 'items'">物品信息</button>
          <button v-if="editable && assetTab === 'characters'" type="button" class="btn light sm asset-add-btn" @click="openAssetEditor('characters', {})">＋ 添加人物</button>
          <button v-if="editable && assetTab === 'items'" type="button" class="btn light sm asset-add-btn" @click="openAssetEditor('items', {})">＋ 添加物品</button>
        </div>

        <div v-if="assetTab === 'characters'" class="asset-grid">
          <article v-for="character in blueprint.characters" :key="character.key" class="info-card asset-card">
            <CharacterAvatar class="thumb" :name="character.name" :color="character.color" :src="character.portraitUrl" />
            <div class="grow">
              <h3>{{ character.name }}<em v-if="character.age || character.gender" class="asset-sub">{{ [character.age && character.age + ' 岁', character.gender].filter(Boolean).join(' · ') }}</em></h3>
              <div class="role">{{ character.role || '身份待补充' }}</div>
              <div class="mini">目标：{{ character.goal || '待补充' }}　性格：{{ character.trait || '待补充' }}</div>
              <div class="mini asset-mini-line">{{ character.appearance || '外貌待补充' }}</div>
              <div class="card-foot">
                <button class="btn sm ghost" type="button" @click="openAssetEditor('characters', character)">修改档案</button>
                <button class="btn sm ghost" type="button" @click="openModal({ kind: 'character', key: character.key })">管理图片</button>
              </div>
            </div>
          </article>
          <div v-if="!blueprint.characters.length" class="empty asset-empty-panel">
            <h3>作品还没有人物资料</h3>
            <p>可让 AI 重新整理主要人物，生成后会自动整理人物关系图；也可以手动添加人物档案。</p>
            <button class="btn light" type="button" :disabled="Boolean(regenerating)" @click="regenerate('characters')">{{ regenerating ? '正在整理…' : '让 AI 重新整理' }}</button>
            <button v-if="editable" class="btn light" type="button" @click="openAssetEditor('characters', {})">手动添加人物</button>
          </div>
        </div>

        <section v-if="assetTab === 'characters' && blueprint.characters.length" class="asset-relations">
          <div class="rel-head">
            <h3>人物关系</h3>
            <span>实线合作、虚线隐瞒 / 质疑；点击人物查看档案</span>
            <button class="btn light sm head-action" type="button" :disabled="Boolean(regenerating)" @click="regenerate('relations')">{{ regenerating ? '正在整理…' : '让 AI 重新整理' }}</button>
          </div>
          <RelationBoard
            :characters="blueprint.characters"
            :edges="blueprint.relations"
            empty-text="暂无人物关系。整理人物关系后，这里会显示作品级关系图。"
            @select="key => openModal({ kind: 'character', key })"
          />
        </section>

        <div v-else-if="assetTab === 'items'" class="asset-grid">
          <article v-for="item in blueprint.items" :key="item.key" class="item-card asset-card">
            <div class="item-art">
              <ThreeViewGlyph v-if="hasItemViews(item)" kind="item" :name="item.name" :icon="item.icon" :urls="itemViewUrls(item)" />
              <ItemGlyph v-else :icon="item.icon" :name="item.name" />
            </div>
            <div class="item-body">
              <div class="top"><span class="mark" aria-hidden="true">{{ itemIconText(item.icon) }}</span><h3>{{ item.name }}</h3></div>
              <p>{{ item.desc || '暂无物品描述。' }}</p>
              <div class="mini">归属 {{ item.owner || '待定' }} · 数量 {{ item.count || '—' }} · 状态 {{ item.state || '待补充' }}</div>
              <div class="card-foot">
                <button class="btn sm ghost" type="button" @click="openAssetEditor('items', item)">修改档案</button>
                <button class="btn sm ghost" type="button" @click="openModal({ kind: 'item', key: item.key })">管理图片</button>
              </div>
            </div>
          </article>
          <div v-if="!blueprint.items.length" class="empty asset-empty-panel">
            <h3>作品还没有物品资料</h3>
            <p>可让 AI 重新整理关键物品，生成后会进入创作台账；也可以手动添加物品档案。</p>
            <button class="btn light" type="button" :disabled="Boolean(regenerating)" @click="regenerate('items')">{{ regenerating ? '正在整理…' : '让 AI 重新整理' }}</button>
            <button v-if="editable" class="btn light" type="button" @click="openAssetEditor('items', {})">手动添加物品</button>
          </div>
        </div>
      </div>
    </PortalLayer>

    <WorkSettings v-if="settingsVisible && work" v-model="settingsVisible" :work="work" @saved="reloadWork" @delete="settingsVisible = false; deleteVisible = true" />
    <WorkDelete v-if="deleteVisible && work" v-model="deleteVisible" :work="work" @deleted="afterDeleted" />
    <PortalLayer :model-value="Boolean(assetEditor)" modal :title="assetEditor?.key ? '修改资产档案' : '添加资产档案'" @update:model-value="closeAssetEditor">
      <form v-if="assetEditor" class="asset-form" @submit.prevent="saveAssetEditor">
        <label v-for="field in assetFields" :key="field.key" class="asset-field">
          <span>{{ field.label }}<em v-if="field.required"> *</em></span>
          <textarea v-if="field.type === 'textarea'" v-model="assetEditor.draft[field.key]" rows="3" :disabled="assetSaving" :placeholder="field.hint || ''" @input="markAssetDraft(assetEditor.kind, assetEditor.key, assetEditor.draft)" />
          <input v-else v-model="assetEditor.draft[field.key]" type="text" :disabled="assetSaving" :placeholder="field.hint || ''" @input="markAssetDraft(assetEditor.kind, assetEditor.key, assetEditor.draft)" />
        </label>
        <p v-if="!editable" class="asset-form-note">作品审核中或没有编辑权限，当前只能查看。</p>
        <div class="row-actions">
          <button type="button" class="btn quiet" :disabled="assetSaving" @click="closeAssetEditor">取消</button>
          <button type="submit" class="btn" :disabled="assetSaving || !editable">{{ assetSaving ? '保存中…' : '保存修改' }}</button>
        </div>
      </form>
    </PortalLayer>
    <PortalLayer v-model="bulkTrialOpen" modal title="一键试读" class="bulk-trial-dialog">
      <div class="bulk-trial">
        <p class="muted">勾选需要开放试读的章节，确认后统一保存。只有审核通过的章节会出现在这里。</p>
        <label class="bulk-trial-all">
          <input type="checkbox" :checked="allTrialSelected" :disabled="bulkTrialBusy" @change="toggleAllTrial($event.target.checked)" />
          <b>全选（共 {{ trialCandidates.length }} 章）</b>
          <small>已选 {{ bulkTrialSelected.length }} 章</small>
        </label>
        <div class="bulk-trial-list">
          <label v-for="chapter in trialCandidates" :key="chapter.chapterId" class="bulk-trial-row">
            <input v-model="bulkTrialSelected" type="checkbox" :value="chapter.chapterId" :disabled="bulkTrialBusy" />
            <span>{{ chapter.chapterTitle || `第 ${chapter.chapterNo} 章` }}</span>
            <small>{{ chapter.isFree === '1' ? '当前已开启' : '当前未开启' }}</small>
          </label>
        </div>
        <div class="row-actions">
          <button type="button" class="btn quiet" :disabled="bulkTrialBusy" @click="bulkTrialOpen = false">取消</button>
          <button type="button" class="btn" :disabled="bulkTrialBusy" @click="saveBulkTrial">{{ bulkTrialBusy ? '保存中…' : `保存（${bulkTrialSelected.length} 章）` }}</button>
        </div>
      </div>
    </PortalLayer>
  </section>
</template>
<script setup>
import { Back } from '@element-plus/icons-vue'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { isAuthFailure } from '../../../auth.js'
import { usePortal } from '../../../utils/portal.js'
import { canEdit as canEditWork, quotaTip, MIN_POINTS_PER_EPISODE } from '../../../utils/creator.js'
import { canSetChapterTrial } from '../../../utils/chapterReview.js'
import { documentText } from '../../../utils/document.js'
import {
  appendToDocument,
  chapterStats,
  characterLedgerLine,
  emptyChapterMeta,
  itemLedgerLine,
  keepAssetFields,
  ledgerCell,
  ledgerToBlueprint,
  nameKey,
  normalizeChapterMeta,
  normalizeBlueprint,
  replaceShot,
  replaceStoryboard,
  parseStoryboardShotTexts,
  shotNumbers
} from '../../../utils/blueprint.js'
import {
  readStudioDraft,
  writeStudioDraft,
  clearStudioDraft,
  writeBlueprint,
  hasSeenAiSummaryHint,
  markAiSummaryHintSeen
} from '../../../composables/useBlueprint.js'
import StudioSubdir from './StudioSubdir.vue'
import WorkViews from './WorkViews.vue'
import ChapterTabs from './ChapterTabs.vue'
const AiDrawer = defineAsyncComponent(() => import('./AiDrawer.vue'))
const BlueprintDetailModal = defineAsyncComponent(() => import('../../../components/blueprint/BlueprintDetailModal.vue'))
import CharacterAvatar from '../../../components/blueprint/CharacterAvatar.vue'
import ItemGlyph from '../../../components/blueprint/ItemGlyph.vue'
import ThreeViewGlyph from '../../../components/blueprint/ThreeViewGlyph.vue'
import RelationBoard from '../../../components/blueprint/RelationBoard.vue'
import { ITEM_VIEWS, itemViewUrls } from '../../../utils/assetImage.js'
import LoadState from '../../../components/LoadState.vue'
import PortalLayer from '../../../components/PortalLayer.vue'
const WorkSettings = defineAsyncComponent(() => import('../Settings.vue'))
const WorkDelete = defineAsyncComponent(() => import('../Delete.vue'))
import { setChapterTrial } from '../../../api/creator.js'
import '../../../assets/styles/creation.css'
import '../../../assets/styles/studio.css'

const { api, user, balance, loadBalance, goWorks, openPanel, handleError } = usePortal()
const route = useRoute()
const router = useRouter()

const VIEWS = new Set(['outline', 'chapter'])
const TABS = new Set(['summary', 'text', 'storyboard', 'assets', 'relations'])
const VIEW_TABS = [
  { key: 'summary', label: '内容概要' },
  { key: 'text', label: '章节文本' },
  { key: 'storyboard', label: '章节分镜' },
  { key: 'assets', label: '资产信息' },
  { key: 'relations', label: '人物关系' }
]
const SECTION_LABELS = { storyCore: '故事核心', world: '世界与规则', characters: '主要人物', items: '关键物品', outline: '作品大纲', relations: '人物关系', all: '全部资料' }

const loading = ref(true)
const loadError = ref('')
const work = ref(null)
const chapters = ref([])
const storyboards = ref([])
const ledger = reactive({ storySummary: '', characters: '', relations: '', foreshadow: '', timeline: '', items: '', props: '', styleGuide: '', outline: '', threads: '', stateBoard: '' })
const blueprintSeed = ref(null)
const blueprintSessionId = ref(null)
const chapterMetas = ref({})
const organizingMeta = ref(false)
const metaError = ref('')

const activeView = ref('outline')
const chapterNo = ref(1)
const tab = ref('summary')
const aiOpen = ref(false)
const aiMounted = ref(false)
watch(aiOpen, open => { if (open) aiMounted.value = true }, { immediate: true })
// 分镜单镜优化：携带目标镜号打开 AI 抽屉，生成后只替换该行。
const aiShotNo = ref(0)
const shotOptions = computed(() => shotNumbers(currentChapter.value?.storyboardContent))
// 「AI 已生成本章起稿概要」提示仅在首次进入本章概要页时展示，切走再回来后隐藏。
const showAiSummaryHint = ref(false)
let aiSummaryVisitKey = ''

const dirty = reactive({ summary: false, text: false, storyboard: false, outline: false, assets: false })
const saving = ref(false)
const saveStep = ref('')
const lastSavedAt = ref('')
const saveFailed = ref(false)
const creatingChapter = ref(false)
const generatingNo = ref(0)
const generatingPreview = ref('')
// 后台批量生成队列（AI 起稿一键生成整集，或从窗口提交）：进页面即恢复最近任务并轮询。
const genJob = ref(null)
let genTimer = null
const submitting = ref(false)
const settingsVisible = ref(false)
const deleteVisible = ref(false)
const modalOpen = ref(false)
const modalMounted = ref(false)
watch(modalOpen, open => { if (open) modalMounted.value = true }, { immediate: true })
const modalKind = ref('story')
const modalKey = ref('')
const regenerating = ref('')
const quota = ref(null)
const effectiveQuota = computed(() => balance?.value != null ? balance.value : quota.value)

/* ───────── 派生状态 ───────── */

const editing = computed(() => canEditWork(user.value, work.value))
const reviewing = computed(() => work.value?.status === 'reviewing')
const editable = computed(() => editing.value && !saving.value && !creatingChapter.value)
// 试读开关：章节级设置从详情页收进工作台，放在「内容概要」页与章节资料一起编辑。
const trialSaving = ref(null)
const trialAllowed = computed(() => canSetChapterTrial(currentChapter.value, work.value?.status))
// 大纲手改：书名走作品基础信息，故事主线/三幕/结尾悬念写回台账 outline 原文。
// 编辑中的值先留在 outlineDraft，任何位置点保存时由统一 save() 落盘。
const outlineDraft = ref(null)
function acceptOutlineDraft(draft) {
  outlineDraft.value = draft
  dirty.outline = Boolean(draft && (String(draft.outline || '').trim() || draft.title !== (work.value?.title || '')))
}
/** 把大纲草稿写库：书名走作品设置接口，大纲原文走台账。 */
async function flushOutline() {
  const draft = outlineDraft.value
  const workId = work.value?.workId
  if (!draft || !workId) return true
  try {
    await Promise.all([
      api.value.updateWork(workId, { title: draft.title, summary: work.value.summary, cover: work.value.cover }),
      api.value.saveWorkLedger(workId, { outline: draft.outline })
    ])
    work.value.title = draft.title
    ledger.outline = draft.outline
    // 重新从台账派生资料，资产页与其它视图同步看到新大纲。
    const fromLedger = ledgerToBlueprint({ ...ledger, updateTime: work.value.updateTime })
    if (blueprintSeed.value) {
      blueprintSeed.value.outline = fromLedger.outline
      blueprintSeed.value.storyCore = fromLedger.storyCore
      mergeLedgerAssets(blueprintSeed.value)
      try { writeBlueprint(workId, blueprintSeed.value) } catch { /* 本地兜底失败不阻塞展示 */ }
    }
    outlineDraft.value = null
    return true
  } catch (failure) {
    await handleError(failure)
    return false
  }
}

// 会话资料是起稿时的快照：后续章节生成冒出的新人物只进了台账（ledger），
// 章节整理带出的新人物在章节资料（chapter-meta）里。加载时把这两处不在会话
// 资料里的人物/物品补进种子（同名条目只填空字段，会话里的生成图保留），
// 这样资产列表完整，后续新人物也能直接生成三视图。
function mergeLedgerAssets(seed) {
  if (!seed) return seed
  const sameName = (a, b) => String(a || '').trim() && String(a || '').trim() === String(b || '').trim()
  const mergeList = (target, source, fillFields) => {
    const list = Array.isArray(target) ? target : []
    for (const entry of source || []) {
      if (!entry?.name) continue
      const hit = list.find(item => (item.key && entry.key && item.key === entry.key) || sameName(item.name, entry.name))
      if (!hit) { list.push(entry); continue }
      for (const field of fillFields) {
        if (!String(hit[field] ?? '').trim() && entry[field]) hit[field] = entry[field]
      }
    }
    return list
  }
  const fromLedger = ledgerToBlueprint({ ...ledger, updateTime: work.value?.updateTime })
  seed.characters = mergeList(seed.characters, fromLedger.characters, ['role', 'age', 'gender', 'appearance', 'trait', 'goal', 'growth', 'secret', 'note'])
  seed.items = mergeList(seed.items, fromLedger.items, ['desc', 'state', 'owner', 'count', 'note'])
  // 章节资料里出现过的人物（cast）同样补档：键与台账/会话同口径（nameKey）。
  const metas = chapterMetas.value || {}
  for (const no of Object.keys(metas).sort((a, b) => Number(a) - Number(b))) {
    for (const cast of metas[no]?.cast || []) {
      const name = String(cast?.name || '').trim()
      if (!name) continue
      const key = cast.key || nameKey('c', name)
      const exists = seed.characters.some(item => item.key === key || sameName(item.name, name))
      if (!exists) seed.characters.push({ key, name, role: cast.role || '' })
    }
  }
  return seed
}

// 返回上一级：作品编辑页的上一级是作品详情。
function backToDetail() {
  if (work.value?.workId) router.push('/works/' + work.value.workId)
  else goWorks()
}

async function toggleTrial(enabled) {
  if (!editing.value || !trialAllowed.value || trialSaving.value !== null) return
  const chapter = currentChapter.value
  if (!chapter?.chapterId) return
  const workId = work.value?.workId
  trialSaving.value = chapter.chapterId
  try {
    await setChapterTrial(workId, chapter.chapterId, enabled)
    chapter.isFree = enabled ? '1' : '0'
    ElMessage.success(enabled ? '已开启本章试读' : '已关闭本章试读')
  } catch (failure) {
    await handleError(failure)
  } finally { trialSaving.value = null }
}

/* ───────── 一键试读：批量勾选章节并统一保存试读开关 ───────── */
const bulkTrialOpen = ref(false)
const bulkTrialSelected = ref([])
const bulkTrialBusy = ref(false)
const trialCandidates = computed(() => chapters.value.filter(chapter => canSetChapterTrial(chapter, work.value?.status)))
const allTrialSelected = computed(() => trialCandidates.value.length > 0 && bulkTrialSelected.value.length === trialCandidates.value.length)
function openBulkTrial() {
  if (!editing.value) { ElMessage.warning('作品审核中或没有编辑权限，暂不能设置试读'); return }
  if (!trialCandidates.value.length) { ElMessage.info('还没有可设置试读的章节'); return }
  bulkTrialSelected.value = trialCandidates.value.filter(chapter => chapter.isFree === '1').map(chapter => chapter.chapterId)
  bulkTrialOpen.value = true
}
function toggleAllTrial(checked) {
  bulkTrialSelected.value = checked ? trialCandidates.value.map(chapter => chapter.chapterId) : []
}
// 只提交与当前状态不同的章节，逐章调用试读接口；部分失败时保留失败章节供重试。
async function saveBulkTrial() {
  if (bulkTrialBusy.value) return
  const workId = work.value?.workId
  if (!workId) return
  const selected = new Set(bulkTrialSelected.value)
  const changes = trialCandidates.value.filter(chapter => (chapter.isFree === '1') !== selected.has(chapter.chapterId))
  if (!changes.length) { ElMessage.info('试读设置没有变化'); bulkTrialOpen.value = false; return }
  bulkTrialBusy.value = true
  let firstFailure = null
  let failed = 0
  try {
    const queue = changes.slice()
    const workers = Array.from({ length: Math.min(5, queue.length) }, async () => {
      while (queue.length) {
        const chapter = queue.shift()
        const enabled = selected.has(chapter.chapterId)
        try {
          await setChapterTrial(workId, chapter.chapterId, enabled)
          chapter.isFree = enabled ? '1' : '0'
        } catch (failure) {
          failed += 1
          if (!firstFailure) firstFailure = failure
        }
      }
    })
    await Promise.all(workers)
  } finally { bulkTrialBusy.value = false }
  if (failed) {
    await handleError(firstFailure)
    ElMessage.warning(`${changes.length - failed} 章已保存，${failed} 章失败，可重试`)
    return
  }
  const opened = changes.filter(chapter => selected.has(chapter.chapterId)).length
  ElMessage.success(`已更新 ${changes.length} 章试读（开启 ${opened} 章）`)
  bulkTrialOpen.value = false
}
const isChapterView = computed(() => activeView.value === 'chapter')
const viewTabs = computed(() => isChapterView.value ? VIEW_TABS : [])
const metaTab = computed(() => isChapterView.value && ['assets', 'relations'].includes(tab.value))
const blueprint = computed(() => normalizeBlueprint(blueprintSeed.value))
const workMeta = computed(() => ({
  genre: work.value?.genreName || '未分类',
  planEpisodes: Math.max(Number(blueprint.value.planEpisodes) || 12, ...chapters.value.map(chapter => chapter.chapterNo)),
  minutesPerEpisode: Number(work.value?.duration) > 0 ? Number(work.value.duration) / 60 : Number(blueprint.value.minutesPerEpisode) || 2
}))
const currentChapter = computed(() => chapters.value.find(chapter => Number(chapter.chapterNo) === Number(chapterNo.value)) || null)
const currentMeta = computed(() => {
  const stored = chapterMetas.value[Number(chapterNo.value)] || emptyChapterMeta(chapterNo.value)
  return normalizeChapterMeta(stored, chapterNo.value)
})

watch(
  [() => work.value?.workId, activeView, chapterNo, tab, () => currentMeta.value.aiSummary],
  ([workId, view, no, currentTab, aiSummary]) => {
    const onSummary = Boolean(workId) && view === 'chapter' && currentTab === 'summary'
    if (!onSummary) {
      aiSummaryVisitKey = ''
      showAiSummaryHint.value = false
      return
    }
    const visitKey = `${workId}:${no}`
    if (visitKey !== aiSummaryVisitKey) {
      aiSummaryVisitKey = visitKey
      showAiSummaryHint.value = false
    }
    if (!aiSummary || showAiSummaryHint.value) return
    if (!hasSeenAiSummaryHint(workId, no)) {
      showAiSummaryHint.value = true
      markAiSummaryHintSeen(workId, no)
    }
  },
  { immediate: true }
)
const currentStoryboard = computed(() => storyboards.value.find(board => boardMatchesChapter(board, currentChapter.value)) || null)
const activeTabForAi = computed(() => tab.value === 'text' || tab.value === 'storyboard')
const aiMode = computed(() => tab.value === 'storyboard' ? 'storyboard' : 'text')
const aiAvailable = computed(() => isChapterView.value && activeTabForAi.value && Boolean(currentChapter.value))
const anyDirty = computed(() => dirty.summary || dirty.text || dirty.storyboard || dirty.outline || dirty.assets)
const genRunning = computed(() => Boolean(genJob.value) && ['queued', 'running'].includes(genJob.value.status))
const genResumable = computed(() => Boolean(genJob.value) && genJob.value.status === 'paused')
const genVisible = computed(() => genRunning.value || genResumable.value)
const genPercent = computed(() => {
  const total = Number(genJob.value?.total) || 0
  if (!total) return 0
  return Math.min(100, Math.floor((Number(genJob.value?.doneCount) || 0) / total * 100))
})
const genStatusText = computed(() => {
  const job = genJob.value
  if (!job) return ''
  if (job.status === 'queued') return '已提交，正在准备创作台账…'
  if (job.status === 'paused') return job.lastError || '生成已暂停，可继续生成'
  if (job.currentNo) return `正在写第 ${job.currentNo} 集：${job.currentTitle || ''}；已完成的章节会自动出现在左侧`
  return 'AI 正在逐集生成，关掉页面也会在后台继续'
})

const stats = computed(() => chapterStats({
  chapter: currentChapter.value || {},
  storyboard: currentStoryboard.value || (currentChapter.value ? { content: currentChapter.value.storyboardContent } : null),
  meta: currentMeta.value
}))

const footDot = computed(() => saveFailed.value ? 'bad' : anyDirty.value ? 'dirty' : '')
const footSaveText = computed(() => {
  if (saving.value) return saveStep.value || '正在保存…'
  if (saveFailed.value) return '保存失败，修改已暂存本机'
  if (anyDirty.value) return '有未保存的修改'
  return lastSavedAt.value ? `草稿已保存 · ${lastSavedAt.value}` : '草稿已保存'
})
const footInfo = computed(() => {
  if (!isChapterView.value) return '作品资料为只读参考 · 可让 AI 重新整理任一资料'
  if (!currentChapter.value) return '还没有章节'
  const total = Math.max(chapters.value.length, workMeta.value.planEpisodes)
  const parts = [`第 ${chapterNo.value} 章 / ${total}`]
  if (tab.value === 'text') parts.push(`正文约 ${stats.value.words} 字`)
  else if (tab.value === 'storyboard') parts.push(`分镜 ${stats.value.shots} 行`)
  else if (tab.value === 'assets') parts.push(`本章出场 ${stats.value.cast} 人 · 物品 ${stats.value.items} 件`)
  else if (tab.value === 'relations') parts.push(`本章关系 ${stats.value.relations} 条`)
  else parts.push(`概要 ${stats.value.summaryWords} 字`, '本章内容独立保存')
  return parts.join(' · ')
})
const prevChapter = computed(() => {
  const previous = chapters.value
    .filter(chapter => Number(chapter.chapterNo) === Number(chapterNo.value) - 1)
    .map(chapter => chapter.plainText ?? documentText(chapter.content))
    .join('')
  return previous
})

/* ───────── 数据装载 ───────── */

let loadToken = 0
async function load() {
  const token = ++loadToken
  loading.value = true
  loadError.value = ''
  try {
    const workId = Number(route.params.id)
    if (!Number.isSafeInteger(workId) || workId < 1) throw new Error('作品编号不正确')
    // 所有只依赖 workId 的接口立即可并发，拿到作品目录后立刻解除全屏加载态并并行拉当前章节正文/分镜。
    const workPromise = api.value.getWork(workId, { includeChapterContent: false })
    const secondaryPromise = Promise.allSettled([
      api.value.getWorkLedger ? api.value.getWorkLedger(workId) : Promise.resolve(null),
      api.value.listWorkStoryboards ? api.value.listWorkStoryboards(workId) : Promise.resolve([]),
      api.value.getWorkBlueprint(workId),
      api.value.getChapterMeta(workId)
    ])
    const genJobPromise = api.value?.getLatestGenJob ? api.value.getLatestGenJob(workId).catch(() => null) : Promise.resolve(null)

    const detail = await workPromise
    if (token !== loadToken) return
    work.value = detail?.work || null
    if (!work.value) throw new Error('作品不存在或已被删除')
    applyChapters(detail)
    if (detail?.blueprint && !blueprintSeed.value) blueprintSeed.value = detail.blueprint
    applyRouteState()
    loading.value = false

    const [ledgerResult, storyboardResult, blueprintResult, metaResult] = await secondaryPromise
    if (token !== loadToken || work.value?.workId !== workId) return
    Object.assign(ledger, {
      storySummary: ledgerResult.status === 'fulfilled' ? (ledgerResult.value?.storySummary || '') : '',
      characters: ledgerResult.status === 'fulfilled' ? (ledgerResult.value?.characters || '') : '',
      relations: ledgerResult.status === 'fulfilled' ? (ledgerResult.value?.relations || '') : '',
      foreshadow: ledgerResult.status === 'fulfilled' ? (ledgerResult.value?.foreshadow || '') : '',
      timeline: ledgerResult.status === 'fulfilled' ? (ledgerResult.value?.timeline || '') : '',
      items: ledgerResult.status === 'fulfilled' ? (ledgerResult.value?.items || '') : '',
      props: ledgerResult.status === 'fulfilled' ? (ledgerResult.value?.props || '') : '',
      styleGuide: ledgerResult.status === 'fulfilled' ? (ledgerResult.value?.styleGuide || '') : '',
      outline: ledgerResult.status === 'fulfilled' ? (ledgerResult.value?.outline || '') : '',
      threads: ledgerResult.status === 'fulfilled' ? (ledgerResult.value?.threads || '') : '',
      stateBoard: ledgerResult.status === 'fulfilled' ? (ledgerResult.value?.stateBoard || '') : ''
    })
    if (metaResult.status === 'fulfilled') {
      chapterMetas.value = metaResult.value || {}
      metaError.value = ''
    } else {
      metaError.value = metaResult.reason?.message || '本章资料读取失败'
      if (metaResult.reason?.status) handleError(metaResult.reason)
    }
    storyboards.value = normalizeStoryboards(storyboardResult.status === 'fulfilled' ? storyboardResult.value : [])
    mergeStoryboardsIntoChapters()
    const session = blueprintResult.status === 'fulfilled' ? blueprintResult.value : null
    blueprintSessionId.value = session?.sessionId || null
    blueprintSeed.value = mergeLedgerAssets(session?.blueprint || detail.blueprint || ledgerToBlueprint({ ...ledger, updateTime: work.value.updateTime }))
    if (blueprintResult.status === 'rejected') ElMessage.warning('未能读取作品资料会话，可刷新工作台重试')
    await restoreDraft()
    if (balance?.value == null) loadQuota()
    const latest = await genJobPromise
    if (token === loadToken && work.value?.workId === workId && latest?.jobId) {
      genJob.value = latest
      if (genRunning.value) startGenPolling()
    }
  } catch (failure) {
    if (token !== loadToken) return
    loadError.value = failure.message || '作品加载失败'
    if (failure?.status) await handleError(failure)
  } finally {
    if (token === loadToken) loading.value = false
  }
}

async function refreshChapterMeta() {
  const workId = work.value?.workId
  if (!workId) return
  metaError.value = ''
  try {
    const result = await api.value.getChapterMeta(workId)
    if (work.value?.workId === workId) chapterMetas.value = result || {}
  } catch (failure) {
    if (work.value?.workId === workId) metaError.value = failure?.message || '本章资料读取失败'
    if (failure?.status) await handleError(failure)
  }
}

function applyChapters(detail, { preserveLoaded = false } = {}) {
  const prevById = new Map()
  const prevByNo = new Map()
  if (preserveLoaded) {
    for (const prev of chapters.value) {
      if (prev.chapterId != null) prevById.set(Number(prev.chapterId), prev)
      prevByNo.set(Number(prev.chapterNo), prev)
    }
  }
  const list = detail?.chapters
  chapters.value = (Array.isArray(list) ? list : []).map(chapter => {
    const no = Number(chapter.chapterNo) || 0
    const prev = preserveLoaded ? ((chapter.chapterId != null && prevById.get(Number(chapter.chapterId))) || prevByNo.get(no)) : null
    const keepContent = Boolean(prev?.contentLoaded && detail.chapterContentIncluded === false)
    const content = keepContent ? prev.content : (chapter.content || '')
    return {
      ...chapter,
      chapterNo: no,
      chapterTitle: chapter.chapterTitle || `第 ${no} 章`,
      chapterId: chapter.chapterId ?? null,
      summary: chapter.summary || '',
      content,
      contentLoaded: keepContent || detail.chapterContentIncluded !== false,
      contentError: '',
      storyboardContent: prev?.storyboardLoaded ? prev.storyboardContent : '',
      storyboardLoaded: Boolean(prev?.storyboardLoaded),
      plainText: keepContent ? prev.plainText : documentText(content)
    }
  }).sort((a, b) => a.chapterNo - b.chapterNo)
  mergeStoryboardsIntoChapters()
}

const chapterRequests = new WeakMap()
const storyboardRequests = new WeakMap()
function loadChapterContent(chapter) {
  if (!chapter?.chapterId || chapter.contentLoaded) return Promise.resolve()
  if (chapterRequests.has(chapter)) return chapterRequests.get(chapter)
  const workId = work.value.workId
  chapter.contentError = ''
  const request = api.value.getWorkChapter(workId, chapter.chapterId).then(row => {
    chapter.content = row.formattedContent || row.content || ''
    chapter.plainText = documentText(chapter.content)
    chapter.contentLoaded = true
  }).catch(failure => {
    chapter.contentError = failure.message || '章节正文加载失败'
    if (work.value?.workId === workId && isAuthFailure(failure)) handleError(failure)
  }).finally(() => chapterRequests.delete(chapter))
  chapterRequests.set(chapter, request)
  return request
}

// 分镜页默认打开 AI 助手：左侧菜单下线后，拆镜入口只在这里。
watch([loading, isChapterView, currentChapter, tab], ([ready, inChapter, chapter, currentTab]) => {
  if (!ready || !inChapter || !chapter || !editing.value) return
  if (currentTab === 'storyboard' && !aiOpen.value) aiOpen.value = true
}, { immediate: false })
watch([loading, isChapterView, currentChapter, tab, aiOpen], () => {
  if (!isChapterView.value) return
  if (tab.value === 'text' || aiOpen.value) loadChapterContent(currentChapter.value)
  if (!loading.value && tab.value === 'storyboard') loadChapterStoryboard(currentChapter.value)
  if (aiOpen.value) loadChapterContent(chapters.value.find(chapter => chapter.chapterNo === chapterNo.value - 1))
})

const workVideos = ref([])
const workVideosFor = ref(null)
async function ensureWorkVideos() {
  const wid = work.value?.workId
  if (!wid || workVideosFor.value === wid) return
  workVideosFor.value = wid
  try {
    const detail = await api.value.getVideoCollection(wid)
    if (work.value?.workId === wid) workVideos.value = detail?.videos || []
  } catch {
    workVideos.value = []
    workVideosFor.value = null
  }
}
const currentBoard = computed(() => (currentChapter.value
  ? storyboards.value.find(board => boardMatchesChapter(board, currentChapter.value)) || null
  : null))
const currentShotVideos = computed(() => {
  const map = {}
  const sid = currentBoard.value?.storyboardId
  if (!sid) return map
  for (const video of workVideos.value || []) {
    if (String(video.sourceStoryboardId) === String(sid) && video.shotNo) map[video.shotNo] = video.videoId
  }
  return map
})
async function makeShotVideo(shotNo) {
  await ensureWorkVideos()
  const board = currentBoard.value
  if (!board?.storyboardId) { ElMessage.warning('请先保存本章分镜，再制作视频'); return }
  const existing = currentShotVideos.value[shotNo]
  if (existing) { router.push('/works/videos/' + existing); return }
  router.push({ path: '/works/videos/create', query: { workId: work.value.workId, storyboardId: board.storyboardId, shotNo } })
}
const batchBusy = ref(false)
async function batchShotVideos() {
  if (batchBusy.value) return
  const board = currentBoard.value
  if (!board?.storyboardId) { ElMessage.warning('请先保存本章分镜，再批量生成视频'); return }
  await ensureWorkVideos()
  const total = parseStoryboardShotTexts(currentChapter.value?.storyboardContent || '').length
  if (!total) { ElMessage.warning('本章还没有镜头，无法批量生成'); return }
  const missing = Array.from({ length: total }, (_, i) => i + 1).filter(no => !currentShotVideos.value[no])
  if (!missing.length) { ElMessage.success(`本章 ${total} 个镜头都已有视频`); return }
  try {
    await ElMessageBox.confirm(`将按镜头逐条生成视频：共 ${missing.length} 个镜头尚无视频（本章已生成的 ${total - missing.length} 个跳过），确认继续？`, '批量生成视频', { confirmButtonText: '开始生成', cancelButtonText: '取消', type: 'warning' })
  } catch { return }
  batchBusy.value = true
  let ok = 0
  let fail = 0
  const loading = ElMessage({ message: `批量生成中…（0/${missing.length}）`, type: 'info', duration: 0 })
  try {
    for (let idx = 0; idx < missing.length; idx++) {
      const shotNo = missing[idx]
      try {
        await api.value.createVideo({ storyboardId: board.storyboardId, shotNo, title: `${currentChapter.value.chapterTitle || '分镜视频'}·镜头${shotNo}` })
        ok++
      } catch { fail++ }
      try { loading.message = `批量生成中…（${idx + 1}/${missing.length}）` } catch { /* 提示更新失败不阻断批量 */ }
    }
  } finally {
    loading.close()
    batchBusy.value = false
    workVideosFor.value = null
    await ensureWorkVideos()
  }
  ElMessage[fail ? 'warning' : 'success'](`批量生成完成：成功 ${ok} 条${fail ? `，失败 ${fail} 条` : ''}`)
}

function loadChapterStoryboard(chapter) {
  if (!chapter?.chapterId || chapter.storyboardLoaded || storyboardRequests.has(chapter)) return
  ensureWorkVideos()
  const workId = work.value.workId
  chapter.storyboardError = ''
  const request = api.value.listWorkStoryboards(workId, { chapterId: chapter.chapterId }).then(result => {
    const board = normalizeStoryboards(result).find(item => boardMatchesChapter(item, chapter))
    if (work.value?.workId !== workId) return
    if (board) {
      const index = storyboards.value.findIndex(item => boardMatchesChapter(item, chapter))
      if (index < 0) storyboards.value.push(board)
      else storyboards.value.splice(index, 1, board)
      if (currentChapter.value !== chapter || !dirty.storyboard) chapter.storyboardContent = board.content || ''
    }
    chapter.storyboardLoaded = true
  }).catch(failure => {
    chapter.storyboardError = failure.message || '本章分镜加载失败'
    if (work.value?.workId === workId && isAuthFailure(failure)) handleError(failure)
  }).finally(() => storyboardRequests.delete(chapter))
  storyboardRequests.set(chapter, request)
}

// 分镜内容并入章节：按 chapterId / chapterNo / 标题三重匹配。
function mergeStoryboardsIntoChapters() {
  for (const chapter of chapters.value) {
    const board = storyboards.value.find(item => boardMatchesChapter(item, chapter))
    if (board && typeof board.content === 'string' && !dirty.storyboard) chapter.storyboardContent = board.content
  }
}

function normalizeStoryboards(value) {
  const list = Array.isArray(value) ? value : value?.list || value?.rows || []
  return list
}

function boardMatchesChapter(board, chapter) {
  if (!board || !chapter) return false
  if (board.chapterId && chapter.chapterId) return Number(board.chapterId) === Number(chapter.chapterId)
  if (board.chapterNo) return Number(board.chapterNo) === Number(chapter.chapterNo)
  return Boolean(board.chapterTitle && board.chapterTitle === chapter.chapterTitle)
}

async function loadQuota() {
  if (typeof loadBalance === 'function') { await loadBalance(); return }
  if (!api.value?.getAiQuota || !user.value?.userId) return
  try { quota.value = (await api.value.getAiQuota(user.value.userId)).available } catch { quota.value = null }
}
// AI 抽屉每完成一次生成就重拉余额，顶栏与抽屉同步刷新（共享 balance，只请求一次）。
function onAiUsed() {
  window.dispatchEvent(new CustomEvent('points-changed'))
}

/** 后台队列每推一集/收尾时刷新顶栏积分：refreshAfterGen 有未保存修改会提前返回，这里不受影响。 */
function notifyPointsChanged() {
  window.dispatchEvent(new CustomEvent('points-changed'))
}

/* ───────── 批量生成进度（后台队列） ───────── */

function stopGenPolling() {
  if (genTimer) clearInterval(genTimer)
  genTimer = null
}

function startGenPolling() {
  stopGenPolling()
  genTimer = setInterval(() => {
    if (document.visibilityState === 'visible') pollGenJob()
  }, 4000)
}

/** 进页面恢复最近一条任务：生成中/暂停则显示进度条并轮询。 */
async function initGenJob() {
  stopGenPolling()
  genJob.value = null
  const workId = work.value?.workId
  if (!workId || !api.value?.getLatestGenJob) return
  try {
    const latest = await api.value.getLatestGenJob(workId)
    if (work.value?.workId !== workId || !latest?.jobId) return
    genJob.value = latest
    if (genRunning.value) startGenPolling()
  } catch { /* 进度接口失败不影响正文编辑 */ }
}

async function pollGenJob() {
  const workId = work.value?.workId
  const job = genJob.value
  if (!workId || !job?.jobId) { stopGenPolling(); return }
  try {
    const latest = await api.value.getGenJob(workId, job.jobId)
    if (!latest?.jobId) return
    const before = Number(genJob.value?.doneCount) || 0
    const beforeStatus = genJob.value?.status
    genJob.value = latest
    if (latest.doneCount !== before) { await refreshAfterGen(); notifyPointsChanged() }
    if (!genRunning.value) {
      stopGenPolling()
      if (latest.status === 'succeeded' && beforeStatus !== 'succeeded') {
        await refreshAfterGen()
        notifyPointsChanged()
        ElMessage.success(`AI 已生成 ${latest.total} 集`)
      }
    }
  } catch { /* 网络抖动：保持轮询 */ }
}

/** 队列推进后刷新章节列表；有未保存修改时不动，避免覆盖手写内容。 */
async function refreshAfterGen() {
  // 全书任何一处有未保存修改时都不整体重载，避免覆盖手写的大纲 / 资产。
  if (anyDirty.value || saving.value || creatingChapter.value) return
  await reloadWork()
}

async function cancelGen() {
  if (!genJob.value?.jobId) return
  try {
    await ElMessageBox.confirm('取消后已生成的章节保留，未生成的集不再继续。是否取消？', '取消批量生成', { confirmButtonText: '取消生成', cancelButtonText: '继续生成', type: 'warning' })
  } catch { return }
  try {
    const job = await api.value.cancelGenJob(work.value.workId, genJob.value.jobId)
    if (job) genJob.value = job
    stopGenPolling()
    ElMessage.info('已取消，已生成的章节已保留')
  } catch (failure) { await handleError(failure) }
}

async function resumeGen() {
  if (!genJob.value?.jobId) return
  try {
    const job = await api.value.resumeGenJob(work.value.workId, genJob.value.jobId)
    if (job) genJob.value = job
    startGenPolling()
    ElMessage.success('已继续生成')
  } catch (failure) { await handleError(failure) }
}

async function reloadWork() {
  const detail = await api.value.getWork(Number(route.params.id), { includeChapterContent: false })
  work.value = detail?.work || work.value
  applyChapters(detail, { preserveLoaded: true })
  if (!blueprintSeed.value) blueprintSeed.value = ledgerToBlueprint(ledger)
}

/* ───────── 路由同步 ───────── */

let lastPushedKey = ''
const queryKey = q => `${q?.view || ''}|${q?.chapter || ''}|${q?.tab || ''}`

// 把 URL 的 view/chapter/tab 落到本地状态；非法值回落到大纲视图。
function applyRouteState() {
  const queryView = String(route.query.view || '')
  const view = VIEWS.has(queryView) ? queryView : 'outline'
  activeView.value = view
  if (view === 'chapter') {
    const wanted = Number(route.query.chapter)
    const exists = chapters.value.some(chapter => Number(chapter.chapterNo) === wanted)
    chapterNo.value = exists ? wanted : (chapters.value[0]?.chapterNo || 1)
    const rawTab = String(route.query.tab || '')
    // 旧链接里的 cast / items 页签统一落到合并后的资产信息页。
    const wantedTab = rawTab === 'cast' || rawTab === 'items' ? 'assets' : rawTab
    tab.value = TABS.has(wantedTab) ? wantedTab : 'summary'
  } else {
    const first = chapters.value[0]?.chapterNo || 1
    chapterNo.value = Number(route.query.chapter) || first
    tab.value = 'summary'
  }
  if (!aiAvailable.value) aiOpen.value = false
}

function pushRoute() {
  const query = { view: activeView.value }
  if (activeView.value === 'chapter') { query.chapter = String(chapterNo.value); query.tab = tab.value }
  lastPushedKey = queryKey(query)
  router.replace({ path: `/works/${route.params.id}/studio`, query }).catch(() => {})
}

watch(() => route.query, async next => {
  if (queryKey(next) === lastPushedKey) return
  const changedView = VIEWS.has(String(next.view)) && String(next.view) !== activeView.value
  const changedChapter = next.chapter != null && Number(next.chapter) !== Number(chapterNo.value)
  if (!changedView && !changedChapter) { applyRouteState(); return }
  // 视图/章节变化前先保存当前章，避免丢失手写内容。
  if (anyDirty.value && !await save({ silent: true })) return
  applyRouteState()
})

/* ───────── 视图切换与保存 ───────── */

async function navigate(view) {
  if (view === 'assets') { openAssets(); return }
  if (view === activeView.value) return
  if (anyDirty.value && !await save({ silent: true })) return
  activeView.value = view
  if (view !== 'chapter') aiOpen.value = false
  pushRoute()
}

async function renameChapterPrompt(chapter) {
  if (!chapter?.chapterId || !editable.value) return
  const current = chapter.chapterTitle || ''
  let value
  try {
    const result = await ElMessageBox.prompt('输入新的章节名称', `修改章节名称 · 第 ${chapter.chapterNo} 章`, {
      confirmButtonText: '保存',
      cancelButtonText: '取消',
      inputValue: current,
      inputPlaceholder: '章节名称（100 字以内）',
      inputAttrs: { maxlength: 100 },
      inputValidator: text => (text?.trim() ? true : '名称不能为空')
    })
    value = result.value?.trim() || ''
  } catch {
    return // 用户取消或关闭弹窗，不做处理
  }
  if (!value || value === current) return
  try {
    await api.value.renameChapter(work.value.workId, chapter.chapterId, value)
  } catch (error) {
    handleError(error, '章节名称修改失败，请稍后重试')
    return
  }
  chapter.chapterTitle = value
  for (const board of storyboards.value || []) {
    if (Number(board?.chapterId) === Number(chapter.chapterId) || (current && board?.chapterTitle === current)) {
      board.chapterTitle = value
    }
  }
  ElMessage.success('章节名称已修改')
}

async function selectChapter(no) {
  const target = chapters.value.find(chapter => Number(chapter.chapterNo) === Number(no))
  if (!target) return
  if (anyDirty.value && !await save({ silent: true })) return
  activeView.value = 'chapter'
  chapterNo.value = Number(no)
  tab.value = 'summary'
  aiOpen.value = false
  pushRoute()
}

async function setTab(next) {
  if (next === tab.value) return
  if (anyDirty.value && !await save({ silent: true })) return
  tab.value = next
  // 分镜页保留 AI 助手（拆镜默认入口），其余页签收起。
  if (next !== 'text' && next !== 'storyboard') aiOpen.value = false
  pushRoute()
}

function updateSummary(value) {
  if (!currentChapter.value) return
  currentChapter.value.summary = String(value).slice(0, 500)
  dirty.summary = true
}

function updateText(value) {
  if (!currentChapter.value) return
  currentChapter.value.content = value
  currentChapter.value.plainText = documentText(value)
  dirty.text = true
}

function updateStoryboard(value) {
  if (!currentChapter.value) return
  currentChapter.value.storyboardContent = value
  dirty.storyboard = true
}

/**
 * 统一保存：任何位置点保存都落全书的改动（章节概要/正文、分镜、作品大纲、资产档案、作品设置）。
 * 全部成功才清 dirty；失败保留 dirty 并暂存本机。
 */
async function save({ silent = false } = {}) {
  const chapter = currentChapter.value
  const needChapter = Boolean(chapter) && (dirty.summary || dirty.text)
  const needStoryboard = Boolean(chapter) && dirty.storyboard
  const pending = { chapter: needChapter, storyboard: needStoryboard, outline: dirty.outline, assets: dirty.assets }
  if (!Object.values(pending).some(Boolean)) { if (!silent) ElMessage.info('没有需要保存的修改'); return true }
  if (!editable.value) { if (!silent) ElMessage.warning('作品审核中或没有编辑权限，暂不能保存'); return false }
  if (saving.value) return false
  saving.value = true
  saveStep.value = '正在保存全书…'
  let failed = false
  try {
    // 作品大纲 / 资产先落盘：它们是作品级资料，失败时不再继续写章节，避免只保存一半。
    if (dirty.outline) {
      const ok = await flushOutline()
      if (!ok) throw new Error('作品大纲保存失败，请稍后重试')
      dirty.outline = false
    }
    if (dirty.assets) {
      const ok = await flushPendingAsset()
      if (!ok) throw new Error('资产档案保存失败，请稍后重试')
      dirty.assets = false
    }

    if (needChapter) {
      const payload = {
        chapterId: chapter.chapterId || undefined,
        chapterNo: chapter.chapterId ? undefined : chapter.chapterNo,
        chapterTitle: chapter.chapterTitle,
        content: dirty.text || !chapter.chapterId ? chapter.content : undefined,
        summary: chapter.summary
      }
      const result = await api.value.saveChapter(work.value.workId, payload)
      if (!chapter.chapterId) {
        if (!result?.chapterId) throw new Error('保存响应缺少章节编号，请刷新后确认')
        chapter.chapterId = result.chapterId
      }
      dirty.summary = false
      dirty.text = false
    }
    if (needStoryboard) {
      try {
        const board = await api.value.createWorkStoryboard(work.value.workId, {
          chapterId: chapter.chapterId || undefined,
          chapterNo: chapter.chapterNo,
          title: chapter.chapterTitle,
          content: chapter.storyboardContent,
          source: 'manual'
        })
        if (board) {
          const existing = storyboards.value.findIndex(item => boardMatchesChapter(item, chapter))
          const merged = { ...(existing >= 0 ? storyboards.value[existing] : {}), ...board, content: chapter.storyboardContent, chapterId: board.chapterId || chapter.chapterId, chapterNo: chapter.chapterNo }
          if (existing >= 0) storyboards.value.splice(existing, 1, merged)
          else storyboards.value.push(merged)
        }
        dirty.storyboard = false
      } catch (failure) {
        // 分镜接口失败不拖累章节保存：保留 dirty，提示后继续。
        failed = true
        ElMessage.warning(`分镜保存失败：${failure.message || '请稍后重试'}`)
      }
    }
    if (!failed) {
      lastSavedAt.value = new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
      saveFailed.value = false
      clearStudioDraft(work.value.workId)
      if (!silent) ElMessage.success('已保存全书')
    }
  } catch (failure) {
    failed = true
    saveFailed.value = true
    stashUnsaved()
    if (!silent) await handleError(failure)
    else ElMessage.warning(`自动保存失败：${failure.message || '修改已暂存本机'}`)
  } finally {
    saving.value = false
    saveStep.value = ''
  }
  return !failed
}

async function saveNow() { return save({ silent: false }) }

// 空白稿纸里点「让 AI 帮你展开灵感」：直接展开右侧 AI 创作抽屉（只读时不响应）。
function openAiCreate() {
  if (!editing.value || !aiAvailable.value) return
  aiShotNo.value = 0
  aiOpen.value = true
}

// 分镜页单镜「AI 优化」：打开抽屉并锁定镜号。
function optimizeShot(no) {
  if (!editing.value || !aiAvailable.value) return
  aiShotNo.value = Number(no) || 0
  aiOpen.value = true
}

// 保存失败：把未保存字段放进本机缓冲，刷新后提示恢复。
function stashUnsaved() {
  const chapter = currentChapter.value
  if (!chapter) return
  writeStudioDraft(work.value.workId, {
    chapterNo: chapter.chapterNo,
    summary: chapter.summary,
    content: chapter.content,
    storyboard: chapter.storyboardContent,
    savedAt: new Date().toISOString()
  })
}

async function restoreDraft() {
  const draft = readStudioDraft(work.value?.workId)
  if (!draft || !Number(draft.chapterNo)) return
  const chapter = chapters.value.find(item => Number(item.chapterNo) === Number(draft.chapterNo))
  if (!chapter) return
  if (draft.content && !chapter.contentLoaded) await loadChapterContent(chapter)
  // 只在服务器内容为空、且本机确实有内容时回填，避免覆盖服务端最新数据。
  if (!String(chapter.summary || '').trim() && draft.summary) { chapter.summary = draft.summary; dirty.summary = true }
  if (chapter.contentLoaded && !chapter.plainText.trim() && draft.content) { chapter.content = draft.content; chapter.plainText = documentText(draft.content); dirty.text = true }
  if (!String(chapter.storyboardContent || '').trim() && draft.storyboard) { chapter.storyboardContent = draft.storyboard; dirty.storyboard = true }
  if (anyDirty.value) ElMessage.info('检测到上次未保存的修改，已恢复到本章，请确认后保存')
}

/* ───────── 新建章节 ───────── */

async function newChapter() {
  if (!editable.value) { ElMessage.warning('作品审核中或没有编辑权限，暂不能新建章节'); return }
  if (creatingChapter.value) return
  if (anyDirty.value && !await save({ silent: true })) return
  const nextNo = Math.max(0, ...chapters.value.map(chapter => Number(chapter.chapterNo) || 0)) + 1
  const plan = workMeta.value.planEpisodes
  if (nextNo > plan) {
    try {
      await ElMessageBox.confirm(`已达到计划集数（${plan} 集）。是否继续新建第 ${nextNo} 章？`, '计划集数上限', { confirmButtonText: '继续新建', cancelButtonText: '取消', type: 'warning' })
    } catch { return }
  }
  creatingChapter.value = true
  generatingNo.value = nextNo
  generatingPreview.value = ''
  const workId = work.value.workId
  let draft = null
  try {
    generatingPreview.value = 'AI 正在依据作品资料与前情生成本章概要…'
    const result = await api.value.generateStream('chapter-draft', { workId, chapterNo: nextNo })
    if (!result?.draft) throw new Error('生成响应缺少章节草稿')
    draft = result.draft
  } catch (failure) {
    if (failure?.status || failure?.code) await handleError(failure)
    ElMessage.warning(`AI 生成失败，将新建空白章节。${failure?.message || ''}`)
  }
  generatingPreview.value = ''
  // AI 失败/无内容：建空壳章兜底，保证作者仍能写作。
  const title = draft?.title?.trim() || `第 ${nextNo} 章`
  const summary = String(draft?.summary || '').slice(0, 500)
  try {
    const created = await api.value.saveChapter(workId, {
      chapterNo: nextNo,
      chapterTitle: title.slice(0, 100),
      content: '',
      summary
    })
    if (!created?.chapterId) throw new Error('新建章节响应缺少编号')
    chapters.value.push({
      chapterId: created.chapterId,
      chapterNo: nextNo,
      chapterTitle: title,
      summary,
      content: '',
      plainText: '',
      contentLoaded: true,
      contentError: '',
      storyboardContent: '',
      status: '1',
      isFree: '0'
    })
    chapters.value.sort((a, b) => a.chapterNo - b.chapterNo)
    if (draft) {
      try {
        const meta = await api.value.saveChapterMeta(workId, nextNo, {
          cast: draft.cast, items: draft.items, edges: draft.edges, aiSummary: draft.summary, source: 'ai'
        })
        chapterMetas.value = { ...chapterMetas.value, [nextNo]: meta }
      } catch (failure) {
        ElMessage.warning(`章节已创建，资料保存失败。可在本章资料页重新整理。${failure?.message || ''}`)
      }
    }
    await selectChapter(nextNo)
    ElMessage.success(draft ? `第 ${nextNo} 章概要已生成，可继续创作` : `已新建第 ${nextNo} 章，可手动填写概要`)
  } catch (failure) {
    ElMessage.error(`新建章节失败：${failure.message || '请稍后重试'}`)
    if (failure?.status) await handleError(failure)
  } finally {
    creatingChapter.value = false
    generatingNo.value = 0
    loadQuota()
  }
}

// 本章资产选用：把作品级人物 / 物品写进本章资料（去重、保留本章已有记录）。
async function pickChapterAssets(kind, { additions, done, fail }) {
  const workId = work.value?.workId
  const chapter = currentChapter.value
  if (!workId || !chapter || !editable.value) { fail?.(); return }
  const number = chapter.chapterNo
  const stored = chapterMetas.value[number] || emptyChapterMeta(number)
  const existing = Array.isArray(stored[kind]) ? stored[kind] : []
  const seen = new Set(existing.map(entry => entry?.key))
  const merged = existing.concat((additions || []).filter(entry => entry?.key && !seen.has(entry.key) && (seen.add(entry.key), true)))
  try {
    const saved = await api.value.saveChapterMeta(workId, number, { ...stored, [kind]: merged, source: 'manual' })
    if (work.value?.workId === workId) chapterMetas.value = { ...chapterMetas.value, [number]: normalizeChapterMeta(saved || { ...stored, [kind]: merged }, number) }
    ElMessage.success(kind === 'cast' ? '已把选中人物加入本章' : '已把选中物品加入本章')
    done?.()
  } catch (failure) {
    fail?.()
    await handleError(failure)
  }
}

async function organizeChapterMeta() {
  if (!editable.value || organizingMeta.value || !currentChapter.value) return
  const workId = work.value.workId
  const number = currentChapter.value.chapterNo
  if (anyDirty.value && !await save({ silent: true })) return
  organizingMeta.value = true
  try {
    const meta = await api.value.generateChapterMeta({ workId, chapterNo: number })
    if (work.value?.workId === workId) chapterMetas.value = { ...chapterMetas.value, [number]: meta }
    metaError.value = ''
    ElMessage.success('本章资料已整理并保存')
  } catch (failure) {
    ElMessage.warning(failure?.message || '整理本章资料失败，请稍后重试')
    if (failure?.status || failure?.code) await handleError(failure)
  } finally {
    organizingMeta.value = false
    loadQuota()
  }
}

/* ───────── 作品级资料重新整理 ───────── */

function openModal(payload) {
  modalKind.value = payload.kind
  modalKey.value = payload.key || ''
  modalOpen.value = true
}

// 生成图/新人物卡写回远端 blueprint 会话，刷新与换端后仍能从服务器拿到；无会话时仅存本地。
// 图片已经扣过积分，云端写入失败只重试写入，绝不提示「重新生成」——那等于让人再花一次 50 积分。
const pendingMediaSync = ref([])
const retryingMedia = ref(false)
function dropPendingMedia(section, key) {
  const index = pendingMediaSync.value.findIndex(row => row.section === section && row.key === key)
  if (index >= 0) pendingMediaSync.value.splice(index, 1)
}
async function saveMediaRemote(section, key, fields) {
  const payload = { [section]: { [key]: fields } }
  const sessionId = blueprintSessionId.value
  if (sessionId) await api.value.saveBlueprintMedia(sessionId, payload)
  else await api.value.saveBlueprintMediaForWork(work.value.workId, payload)
}
async function persistBlueprintMedia(section, key, fields) {
  if (!blueprintSessionId.value && !work.value?.workId) return
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await saveMediaRemote(section, key, fields)
      dropPendingMedia(section, key)
      return
    } catch { /* 第一次失败静默重试，仍失败进待补队列 */ }
  }
  dropPendingMedia(section, key)
  pendingMediaSync.value.push({ section, key, fields })
  ElMessage.warning('图片已在本地并扣过积分，云端资料写入失败，可在页面提示条重试写入（不需要重新生图）')
}
async function retryMediaSync() {
  if (retryingMedia.value) return
  if (!blueprintSessionId.value && !work.value?.workId) {
    ElMessage.warning('暂时无法写入云端资料，请稍后重试')
    return
  }
  retryingMedia.value = true
  const results = await Promise.all(pendingMediaSync.value.map(async row => {
    try { await saveMediaRemote(row.section, row.key, row.fields); return null }
    catch { return row }
  }))
  const failed = results.filter(Boolean)
  pendingMediaSync.value = failed
  retryingMedia.value = false
  ElMessage[failed.length ? 'warning' : 'success'](failed.length ? `仍有 ${failed.length} 条写入失败，可稍后再试` : '生成图已写入云端资料')
}

// AI 生图结果落回人物卡/物品卡：blueprint 是 computed，必须改 seed 才能生效并随会话保存。
function applyGenImages({ kind, key, patch }) {
  if (!blueprintSeed.value) blueprintSeed.value = normalizeBlueprint(blueprint.value)
  const list = kind === 'character' ? blueprintSeed.value.characters : blueprintSeed.value.items
  const entry = (Array.isArray(list) ? list : []).find(item => item.key === key)
  if (!entry) return
  Object.assign(entry, patch)
  try { writeBlueprint(work.value?.workId, blueprintSeed.value) } catch { /* 本地兜底失败不阻塞展示 */ }
  persistBlueprintMedia(kind === 'character' ? 'characters' : 'items', key,
    kind === 'character'
      ? { name: entry.name, role: entry.role, threeViewUrls: entry.threeViewUrls, portraitUrl: entry.portraitUrl }
      : { name: entry.name, imageUrl: entry.imageUrl, threeViewUrls: entry.threeViewUrls })
}
const modalSection = computed(() => ({ story: 'storyCore', world: 'world', characters: 'characters', character: 'characters', items: 'items', item: 'items', outline: 'outline' })[modalKind.value] || 'storyCore')

/* ───────── 资产信息：人物 / 物品切换查看与修改 ───────── */
const assetTab = ref('characters')
const assetsVisible = ref(false)
// 资产信息在作品编辑页内以右侧抽屉打开，不切换整页视图。
function openAssets(tabKey = '') {
  if (tabKey === 'characters' || tabKey === 'items') assetTab.value = tabKey
  else if (tabKey === 'objects') assetTab.value = 'items'
  assetsVisible.value = true
}
const assetEditor = ref(null)
const assetSaving = ref(false)
const itemIconText = icon => ({ tape: '▤', radio: '◇', note: '▧', key: '⚿', mask: '◈' })[icon] || '◇'
const hasItemViews = item => ITEM_VIEWS.some(view => itemViewUrls(item)[view.key])
const CHARACTER_FIELDS = [
  { key: 'name', label: '姓名', required: true },
  { key: 'age', label: '年龄' },
  { key: 'gender', label: '性别' },
  { key: 'role', label: '身份 / 角色' },
  { key: 'appearance', label: '外貌' },
  { key: 'trait', label: '性格' },
  { key: 'goal', label: '目标' },
  { key: 'growth', label: '成长' },
  { key: 'secret', label: '藏着的事', type: 'textarea' }
]
const ITEM_FIELDS = [
  { key: 'name', label: '名称', required: true },
  { key: 'owner', label: '归属 / 持有人' },
  { key: 'count', label: '数量' },
  { key: 'state', label: '当前状态' },
  { key: 'desc', label: '描述', type: 'textarea' }
]
const assetFields = computed(() => assetEditor.value?.kind === 'characters' ? CHARACTER_FIELDS : ITEM_FIELDS)
function openAssetEditor(kind, item) {
  // 只在输入框真正改动时（@input → markAssetDraft）置脏：打开即置脏会让「点开就取消」
  // 也触发自动保存，把台账整段重写一遍。
  const draft = Object.fromEntries((kind === 'characters' ? CHARACTER_FIELDS : ITEM_FIELDS).map(field => [field.key, item[field.key] ?? '']))
  assetEditor.value = { kind, key: item.key, draft }
}
function closeAssetEditor() {
  if (assetSaving.value) return
  // 新建档案未填名称就关掉（点 ×）：视为放弃，草稿与待保存标记一并清掉，
  // 否则自动保存会反复冲刷空名草稿报「名称不能为空」并卡死到刷新。
  const draft = assetEditor.value?.draft
  if (draft && !String(draft.name || '').trim()) {
    assetDraft.value = null
    dirty.assets = false
  }
  assetEditor.value = null
}
// 人物 / 物品文本回写台账：键名与 parseCharacterBlocks / parsePropsText 的解析口径一致。
const NL = String.fromCharCode(10)
// 台账文本转成一格内容：竖线、换行都会被解析层当分隔符，写入前统一替换为空格。
const cellText = ledgerCell
const linesOf = text => String(text || '').split(NL)
// 取台账行首的名称，口径与 parseCharacterBlocks / parsePropsText 一致。
function firstCell(kind, line) {
  let text = line.trim()
  if (kind === 'characters') {
    while (text && '#>*·•-'.includes(text.charAt(0))) text = text.slice(1).trim()
    let pos = text.length
    for (const sep of ['：', ':', '（', '(']) { const i = text.indexOf(sep); if (i >= 0 && i < pos) pos = i }
    return cellText(text.slice(0, pos))
  }
  let pos = text.length
  for (const sep of ['｜', '|']) { const i = text.indexOf(sep); if (i >= 0 && i < pos) pos = i }
  return cellText(text.slice(0, pos))
}
// 人物：名称（年龄/性别）：身份｜外貌｜性格｜目标｜成长｜藏着的事；
// 物品：名称｜数量｜归属｜状态｜描述。序列化与解析同在 blueprint.js，往返不会错位。
const assetLine = (kind, entry) => kind === 'characters' ? characterLedgerLine(entry) : itemLedgerLine(entry)
// 资产档案修改先记在编辑草稿里；弹窗内保存与任意位置保存都走 flushPendingAsset。
const assetDraft = ref(null)
function markAssetDraft(kind, key, draft) {
  assetDraft.value = { kind, key, draft: { ...draft } }
  dirty.assets = true
}
/** 把资产草稿写回台账；无草稿时视为成功。 */
async function flushPendingAsset() {
  const pending = assetDraft.value
  if (!pending) return true
  // 用 editing（权限本身）而非 editable（含 !saving）：自动保存进行中 saving=true 时
  // editable 恒为 false，会把本该由本次保存落盘的资产草稿误判失败。
  if (!editing.value) return false
  const { kind, key, draft } = pending
  if (!String(draft.name || '').trim()) {
    // 空名草稿（新建未填就关掉编辑器、或编辑中途清空）直接丢弃：自动保存路径
    // 不提示、不卡死在「资产档案保存失败」上（草稿不清会让每次自动保存都失败，
    // 只能刷新页面恢复）。编辑器内点保存时由 saveAssetEditor 先行拦截提示。
    assetDraft.value = null
    dirty.assets = false
    return true
  }
  const entries = kind === 'characters' ? blueprint.value.characters : blueprint.value.items
  const index = (entries || []).findIndex(entry => entry.key === key)
  const previousName = index >= 0 ? entries[index].name : ''
  const field = kind === 'characters' ? 'characters' : 'props'
  const existing = linesOf(ledger[field])
  const position = previousName ? existing.findIndex(line => firstCell(kind, line) === previousName) : -1
  const renamed = Boolean(previousName) && cellText(draft.name) !== previousName
  let value
  if (index < 0) {
    // 新增资产（手动添加）：名称不能与已有条目重名，追加一行到台账末尾
    const newName = cellText(draft.name)
    if (existing.some(line => line.trim() && firstCell(kind, line) === newName)) {
      ElMessage.warning(`已存在同名${kind === 'characters' ? '人物' : '物品'}，请直接修改已有档案`)
      return false
    }
    value = existing.filter(line => line.trim()).concat(assetLine(kind, draft)).join(NL)
  } else if (position >= 0 && !renamed) {
    // 未改名：原地替换该行，保留台账其余内容的顺序与自定义行。
    existing[position] = assetLine(kind, { ...entries[index], ...draft })
    value = existing.join(NL)
  } else {
    // 改名或台账里找不到原行：删掉旧行后按当前资料整段重写，避免留下孤儿行。
    const kept = existing.filter(line => line.trim() && firstCell(kind, line) !== previousName)
    const rewritten = (entries || []).map(entry => assetLine(kind, entry.key === key ? { ...entry, ...draft } : entry))
    value = kept.concat(rewritten.filter(line => !kept.includes(line))).join(NL)
  }
  try {
    await api.value.saveWorkLedger(work.value.workId, { [field]: value })
    ledger[field] = value
    // 重新从台账派生资料，卡片与「作品大纲」里的物品保持一致。
    const fromLedger = ledgerToBlueprint({ ...ledger, updateTime: work.value.updateTime })
    if (blueprintSeed.value) {
      // 台账解析出的条目没有生成图字段，整段替换会把所有人的三视图与证件照抹掉：
      // 图片字段按 key / 名称（含刚改的新名字）带回，改名那条靠 renamed 对上原条目。
      if (kind === 'characters') {
        blueprintSeed.value.characters = keepAssetFields(fromLedger.characters, entries,
          { name: cellText(draft.name), entry: index >= 0 ? entries[index] : null })
      } else {
        blueprintSeed.value.items = keepAssetFields(fromLedger.items, entries,
          { name: cellText(draft.name), entry: index >= 0 ? entries[index] : null })
      }
      try { writeBlueprint(work.value?.workId, blueprintSeed.value) } catch { /* 本地兜底失败不阻塞展示 */ }
    }
    assetDraft.value = null
    return true
  } catch (failure) {
    await handleError(failure)
    return false
  }
}
async function saveAssetEditor() {
  if (!assetEditor.value || !editable.value || assetSaving.value) return
  if (!String(assetEditor.value.draft.name || '').trim()) { ElMessage.warning('名称不能为空'); return }
  assetSaving.value = true
  try {
    const ok = await flushPendingAsset()
    if (ok) { assetEditor.value = null; ElMessage.success('资产资料已更新') }
  } finally {
    assetSaving.value = false
  }
}

async function regenerate(section, instruction = '', key = '') {
  if (!editable.value) { ElMessage.warning('作品审核中或没有编辑权限'); return }
  if (regenerating.value) return
  if (!blueprintSessionId.value) { ElMessage.info('此作品没有已确认的 AI 起稿会话'); return }
  if (quota.value != null && quota.value < MIN_POINTS_PER_EPISODE) { ElMessage.warning(quotaTip(quota.value)); openPanel?.('recharge'); return }
  regenerating.value = section
  try {
    const result = await api.value.generateStream('blueprint/regenerate', {
      sessionId: blueprintSessionId.value, section, key: key || undefined, instruction: instruction || undefined
    })
    if (!result?.blueprint) throw new Error('整理响应缺少作品资料')
    // 整段整理的返回只有文本字段：本地已有的人图带回去，否则一次整理就把三视图清干净。
    const previousSeed = blueprintSeed.value
    blueprintSeed.value = {
      ...result.blueprint,
      characters: keepAssetFields(result.blueprint.characters, previousSeed?.characters),
      items: keepAssetFields(result.blueprint.items, previousSeed?.items)
    }
    try {
      Object.assign(ledger, await api.value.getWorkLedger(work.value.workId))
    } catch {
      ElMessage.warning('资料已保存，台账暂时无法读取，可刷新工作台重试')
    }
    ElMessage.success(`已更新${SECTION_LABELS[section] || '作品资料'}`)
  } catch (failure) {
    ElMessage.warning(failure?.message || '整理失败，请稍后重试')
    if (failure?.status || failure?.code) await handleError(failure)
  } finally {
    regenerating.value = ''
    loadQuota()
  }
}

/* ───────── AI 抽屉写入 ───────── */

function applyAi({ mode, content, shotNo }) {
  if (!currentChapter.value || !editable.value) return
  if (mode === 'text') {
    currentChapter.value.content = appendToDocument(currentChapter.value.content, content)
    currentChapter.value.plainText = documentText(currentChapter.value.content)
    dirty.text = true
    ElMessage.success('已插入到正文，可继续修改后保存')
  } else if (Number(shotNo) > 0) {
    // 单镜优化：只替换目标镜号那一行，其余镜头保持不动。
    const result = replaceShot(currentChapter.value.storyboardContent, shotNo, content)
    if (result.replaced) {
      currentChapter.value.storyboardContent = result.content
      dirty.storyboard = true
      aiShotNo.value = 0
      ElMessage.success(`已替换第 ${String(shotNo).padStart(2, '0')} 镜，可保存本章`)
    } else {
      ElMessage.warning('没有找到该镜号，可改用整章重做')
    }
  } else {
    // 整章重做：旧分镜已在生成前经用户确认删除，这里整表替换（从 01 重新编号，
    // 表头与字段行按镜号解析，不会逐行变成镜头）。
    const result = replaceStoryboard(content)
    if (result.added) {
      currentChapter.value.storyboardContent = result.content
      dirty.storyboard = true
      ElMessage.success(`已应用 ${result.added} 个分镜到分镜页`)
    } else {
      ElMessage.info('本次没有可插入的分镜行')
    }
  }
}

/* ───────── 作品动作 ───────── */

async function submitWork() {
  if (!editing.value || submitting.value) return
  if (anyDirty.value && !await save()) return
  try {
    await ElMessageBox.confirm('提交后作品将进入审核，期间暂不可编辑。', '提交审核', { confirmButtonText: '确认提交', cancelButtonText: '继续编辑' })
  } catch { return }
  submitting.value = true
  try {
    await api.value.submitWork(work.value.workId)
    ElMessage.success('已提交审核')
    await reloadWork()
  } catch (failure) { await handleError(failure) }
  finally { submitting.value = false }
}

// 复用组件时路由参数变化（/works/1/studio → /works/2/studio）必须重载数据：
// 只 watch query 不会触发，旧作品的章节与资料会残留在新作品下。
async function reloadForWork() {
  stopGenPolling()
  genJob.value = null
  chapters.value = []
  storyboards.value = []
  chapterMetas.value = {}
  blueprintSeed.value = null
  blueprintSessionId.value = null
  work.value = null
  dirty.summary = false
  dirty.text = false
  dirty.storyboard = false
  saveFailed.value = false
  lastSavedAt.value = ''
  lastPushedKey = ''
  await load()
}

function afterDeleted() { ElMessage.success('作品已删除'); router.replace('/works') }

// 右上角「删除作品」：与设置页入口同一次二次确认，确认后打开验证码删除弹窗。
function confirmDeleteWork() {
  if (!work.value) return
  ElMessageBox.confirm('删除作品后不可恢复，章节、分镜与成片会一并移除，确认删除？', '删除作品', { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' })
    .then(() => { deleteVisible.value = true })
    .catch(() => {})
}

/* ───────── 键盘、拦截、自动保存 ───────── */

function onKeydown(event) {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return
  if (!isChapterView.value) return
  event.preventDefault()
  save({ silent: false })
}

function onBeforeUnload(event) {
  if (!anyDirty.value) return
  event.preventDefault()
  event.returnValue = '本章还有未保存的修改'
  return event.returnValue
}

let autoTimer = null
function startAutoSave() {
  clearInterval(autoTimer)
  autoTimer = setInterval(() => {
    if (anyDirty.value && editable.value && !saving.value && document.visibilityState === 'visible') save({ silent: true })
  }, 15000)
}

onBeforeRouteLeave(async () => {
  if (!anyDirty.value) return true
  try {
    await ElMessageBox.confirm('全书中还有未保存的修改（章节 / 分镜 / 大纲 / 资产），离开前是否保存？', '未保存的修改', { confirmButtonText: '保存并离开', cancelButtonText: '放弃修改', distinguishCancelAndClose: true, type: 'warning' })
    return await save({ silent: true })
  } catch (action) {
    return action === 'cancel'
  }
})

watch(() => route.params.id, async (next, previous) => {
  if (!next || next === previous) return
  // 直接改地址或浏览器前后退：先把旧作品的修改落盘，再切到新作品。
  if (anyDirty.value) await save({ silent: true })
  if (String(route.params.id) !== String(next)) return
  await reloadForWork()
})

// 切章/切视图前自动保存已经在动作里处理；这里兜底「浏览器后退」。
onMounted(() => {
  load()
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('beforeunload', onBeforeUnload)
  window.addEventListener('recharge-success', loadQuota)
  startAutoSave()
})

onBeforeUnmount(() => {
  clearInterval(autoTimer)
  stopGenPolling()
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('beforeunload', onBeforeUnload)
  window.removeEventListener('recharge-success', loadQuota)
})
</script>
<style scoped>
.gen-panel { margin: 0 0 12px; padding: 12px 14px; border: 1px solid var(--rule-2); background: var(--paper-2); }
.gen-head { display: flex; align-items: center; gap: 10px; font-size: 13px; }
.gen-head b { font-family: var(--serif); font-size: 14px; }
.gen-count { color: var(--ink-2); }
.gen-pct { color: var(--ink-3); }
.gen-head .spacer { flex: 1; }
.gen-bar { margin-top: 8px; height: 5px; border-radius: 3px; background: var(--rule); overflow: hidden; }
.gen-bar span { display: block; height: 100%; background: var(--accent, var(--indigo)); transition: width .3s ease; }
.gen-note { margin: 8px 0 0; font-size: 12px; color: var(--ink-2); }
.gen-note.bad { color: var(--cinnabar); }
/* 一键试读弹窗：批量勾选章节 */
.bulk-trial .muted { margin: 0 0 14px; font-size: 13px; }
.bulk-trial-all, .bulk-trial-row { display: flex; align-items: center; gap: 8px; padding: 8px 10px; font-size: 13px; color: var(--ink-2); cursor: pointer; }
.bulk-trial-all { border: 1px solid var(--rule); border-radius: 4px; background: var(--paper-2); }
.bulk-trial-all small, .bulk-trial-row small { margin-left: auto; color: var(--ink-3); font-size: 12px; }
.bulk-trial-list { max-height: 46vh; overflow-y: auto; margin-top: 8px; border: 1px solid var(--rule); border-radius: 4px; }
.bulk-trial-row + .bulk-trial-row { border-top: 1px solid var(--rule); }
.bulk-trial-row:hover { background: var(--indigo-wash); }
.bulk-trial .row-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
</style>
