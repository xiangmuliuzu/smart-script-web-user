<template>
  <section class="v3-scope" aria-label="资料确认">
    <div class="page">
      <div class="blueprint">
        <header class="blueprint-head">
          <button type="button" class="back-icon-btn" aria-label="返回设定" title="返回设定" @click="backToSetup"><el-icon aria-hidden="true"><Back /></el-icon></button>
          <span class="line" aria-hidden="true"></span><button type="button" class="step-btn" :disabled="busy || Boolean(regenerating)" @click="backToSetup">作品设定</button>
          <span class="line" aria-hidden="true"></span><button type="button" class="step-btn active" aria-current="step">资料确认</button>
          <span class="line" aria-hidden="true"></span><button type="button" class="step-btn" :disabled="!canOpenStudio" @click="goStudioStep">工作台</button>
          <span class="grow"></span>
          <button class="btn quiet" type="button" :disabled="busy || Boolean(regenerating) || !hasDraft" @click="confirm(false)">跳过查看，直接进入工作台</button>
        </header>

        <div class="page-head">
          <div>
            <div class="eyebrow">AI STORY BLUEPRINT</div>
            <h1>《{{ title }}》的作品资料</h1>
            <p>故事核心、世界规则、人物与物品逐项确认；确认后可让 AI 一次生成最多 {{ maxBatch }} 集，也可进入工作台逐集创作。</p>
          </div>
          <button class="btn" type="button" :disabled="busy || Boolean(regenerating) || !hasDraft" @click="confirmBatch">{{ busy ? busyStep : `确认资料，AI 生成 ${batchEpisodes} 集 →` }}</button>
        </div>

        <p v-if="error" class="note bad" role="alert">{{ error }}</p>

        <section v-if="loading" class="blue-empty-block" role="status">正在读取作品资料…</section>
        <section v-else-if="!hasDraft" class="blue-empty-block">
          <h2>没有可确认的作品资料</h2>
          <button v-if="sessionId" class="btn quiet" type="button" @click="load">重新读取</button>
          <button type="button" class="back-icon-btn" aria-label="返回作品设定" title="返回作品设定" @click="backToSetup"><el-icon aria-hidden="true"><Back /></el-icon></button>
        </section>

        <div v-else class="blueprint-grid" :aria-busy="regenerating">
          <article
            class="blue-card wide"
            role="button"
            tabindex="0"
            data-section="storyCore"
            :data-busy="busySection === 'storyCore'"
            @click="openModal('story')"
            @keydown.enter.prevent="openModal('story')"
            @keydown.space.prevent="openModal('story')"
          >
            <button class="regen" type="button" :disabled="busySection !== ''" @click.stop="regenerate('storyCore')">{{ busySection === 'storyCore' ? '正在整理…' : 'AI 重新整理' }}</button>
            <div class="mark" aria-hidden="true">✦</div>
            <h3>故事核心</h3>
            <p>{{ blueprint.storyCore.summary || '故事核心尚未整理，点击卡片让 AI 重新整理。' }}</p>
            <span class="more">查看完整内容 ↗</span>
          </article>

          <article
            class="blue-card"
            role="button"
            tabindex="0"
            data-section="world"
            :data-busy="busySection === 'world'"
            @click="openModal('world')"
            @keydown.enter.prevent="openModal('world')"
            @keydown.space.prevent="openModal('world')"
          >
            <button class="regen" type="button" :disabled="busySection !== ''" @click.stop="regenerate('world')">{{ busySection === 'world' ? '正在整理…' : 'AI 重新整理' }}</button>
            <div class="mark" aria-hidden="true">◌</div>
            <h3>世界与规则</h3>
            <p>{{ worldSummary }}</p>
            <span class="more">查看完整内容 ↗</span>
          </article>

          <article
            class="blue-card half"
            role="button"
            tabindex="0"
            data-section="characters"
            :data-busy="busySection === 'characters'"
            @click="openModal('characters')"
            @keydown.enter.prevent="openModal('characters')"
            @keydown.space.prevent="openModal('characters')"
          >
            <button class="regen" type="button" :disabled="busySection !== ''" @click.stop="regenerate('characters')">{{ busySection === 'characters' ? '正在整理…' : 'AI 重新整理' }}</button>
            <div class="mark" aria-hidden="true">◎</div>
            <h3>主要人物</h3>
            <p>{{ characterSummary }}</p>
            <div v-if="blueprint.characters.length" class="people">
              <figure v-for="character in blueprint.characters.slice(0, 4)" :key="character.key" class="person" tabindex="0" :aria-label="`${character.name}的人物资料`">
                <CharacterAvatar :name="character.name" :color="character.color" :src="character.portraitUrl" />
                <figcaption>{{ character.name }}</figcaption>
                <div class="person-pop" role="tooltip">
                  <div class="pp-head">
                    <b>{{ character.name }}</b>
                    <span>{{ character.role || '身份待补充' }}</span>
                  </div>
                  <dl v-if="personRows(character).length">
                    <template v-for="row in personRows(character)" :key="row.label">
                      <dt>{{ row.label }}</dt><dd>{{ row.value }}</dd>
                    </template>
                  </dl>
                  <p v-else class="pp-empty">人物资料待补充，可让 AI 重新整理主要人物。</p>
                </div>
              </figure>
            </div>
            <span class="more">{{ blueprint.characters.length }} 位人物 · 查看详情 ↗</span>
          </article>

          <article
            class="blue-card half"
            role="button"
            tabindex="0"
            data-section="items"
            :data-busy="busySection === 'items'"
            @click="openModal('items')"
            @keydown.enter.prevent="openModal('items')"
            @keydown.space.prevent="openModal('items')"
          >
            <button class="regen" type="button" :disabled="busySection !== ''" @click.stop="regenerate('items')">{{ busySection === 'items' ? '正在整理…' : 'AI 重新整理' }}</button>
            <div class="mark" aria-hidden="true">◇</div>
            <h3>关键物品</h3>
            <p>{{ itemSummary }}</p>
            <span class="more">{{ blueprint.items.length }} 件物品 · 查看台账 ↗</span>
          </article>
        </div>

        <div v-if="hasDraft" class="blue-actions">
          <div class="batch-field">
            <label for="batch-episodes">一次生成</label>
            <input id="batch-episodes" v-model.number="batchEpisodes" type="number" min="1" :max="maxBatch" step="1" :disabled="busy || Boolean(regenerating)" />
            <span>集（1–{{ maxBatch }}）</span>
          </div>
          <button class="btn" type="button" :disabled="busy || Boolean(regenerating) || !hasDraft" @click="confirmBatch">{{ busy ? busyStep : `确认资料，AI 一次生成 ${batchEpisodes} 集 →` }}</button>
          <button class="btn quiet" type="button" :disabled="busy || Boolean(regenerating)" @click="regenerateAll">{{ regenerating === 'all' ? '正在重新整理全部资料…' : '重新生成全部资料' }}</button>
          <button class="btn quiet" type="button" :disabled="busy || Boolean(regenerating) || !hasDraft" @click="confirm(true)">只确认资料，逐集创作</button>
        </div>
      </div>
    </div>

    <BlueprintDetailModal
      v-if="hasDraft"
      v-model="modalOpen"
      :kind="modalKind"
      :blueprint="blueprint"
      :focus-key="modalKey"
      :show-regen="blueprint.status === 'draft'"
      :busy="busySection !== ''"
      @focus="({ kind, key }) => openModal(kind, key)"
      @regenerate="instruction => regenerateModal(instruction)"
      @images="applyGenImages"
      @clone="cloneCharacterVariant"
    />
  </section>
</template>
<script setup>
import { Back } from '@element-plus/icons-vue'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { usePortal } from '../../../utils/portal.js'
import { quotaTip, MIN_POINTS_PER_EPISODE } from '../../../utils/creator.js'
import { normalizeBlueprint } from '../../../utils/blueprint.js'
import { clearDraft, readBlueprint, takeDraft } from '../../../composables/useBlueprint.js'
import BlueprintDetailModal from '../../../components/blueprint/BlueprintDetailModal.vue'
import CharacterAvatar from '../../../components/blueprint/CharacterAvatar.vue'
import '../../../assets/styles/studio.css'

const { api, user, openPanel, handleError } = usePortal()
const router = useRouter()
const route = useRoute()

const sessionId = computed(() => /^\d+$/.test(route.query.sessionId ?? '') ? String(route.query.sessionId) : '')
const loading = ref(false)
const blueprint = ref(null)
const hasDraft = computed(() => Boolean(blueprint.value))
const title = ref('未命名作品')
const error = ref('')
const busy = ref(false)
const busyStep = ref('')
const regenerating = ref('')
const busySection = ref('')
const modalOpen = ref(false)
const modalKind = ref('story')
const modalKey = ref('')
const createdWorkId = ref(null)
const canOpenStudio = computed(() => !loading.value && !busy.value && !regenerating.value && Boolean(createdWorkId.value))
const quota = ref(null)
// 起稿后一键生成整季：上限 50 集（后端同口径），默认取作品资料里的计划集数。
const maxBatch = 50
const batchEpisodes = ref(12)

const worldSummary = computed(() => {
  const world = blueprint.value?.world
  if (!world) return ''
  if (world.setting) return world.setting
  if (world.rules.length) return world.rules.map(rule => `${rule.name}：${rule.detail}`).join('；')
  return '世界与规则尚未整理，点击卡片让 AI 重新整理。'
})
const characterSummary = computed(() => {
  const list = blueprint.value?.characters || []
  if (!list.length) return '还没有整理出人物，可让 AI 重新整理主要人物。'
  return list.slice(0, 3).map(character => `${character.name}：${character.role || '身份待补充'}`).join('；')
})
const itemSummary = computed(() => {
  const list = blueprint.value?.items || []
  if (!list.length) return '还没有整理出关键物品，可让 AI 重新整理。'
  const tracks = list.reduce((total, item) => total + item.track.length, 0)
  return `${list.map(item => item.name).slice(0, 3).join('、')} 已进入创作台账${tracks ? `，共记录 ${tracks} 条追踪轨迹` : ''}，后续章节会持续维护它们的状态。`
})

/** 头像悬浮卡：只列出有内容的人物字段，避免整片「待补充」占位。 */
function personRows(character) {
  const rows = [
    { label: '年龄 / 性别', value: [character.age, character.gender].filter(Boolean).join(' / ') },
    { label: '外貌与气质', value: character.appearance },
    { label: '性格特点', value: character.trait },
    { label: '人物目标', value: character.goal },
    { label: '人物秘密', value: character.secret },
    { label: '成长线', value: character.growth }
  ]
  return rows.filter(row => row.value)
}

function backToSetup() {
  router.replace({ path: '/works/create/ai', query: sessionId.value ? { sessionId: sessionId.value } : {} })
}

function goStudioStep() {
  if (canOpenStudio.value) return router.push(`/works/${createdWorkId.value}/studio`)
}

// AI 生图结果写回资料卡，并即时存入远端 blueprint 会话，刷新/换端后从服务器取回。
function applyGenImages({ kind, key, patch }) {
  const list = kind === 'character' ? blueprint.value?.characters : blueprint.value?.items
  const entry = (Array.isArray(list) ? list : []).find(item => item.key === key)
  if (!entry) return
  Object.assign(entry, patch)
  persistBlueprintMedia(kind === 'character' ? 'characters' : 'items', key,
    kind === 'character'
      ? { name: entry.name, role: entry.role, threeViewUrls: entry.threeViewUrls, portraitUrl: entry.portraitUrl }
      : { name: entry.name, imageUrl: entry.imageUrl, threeViewUrls: entry.threeViewUrls })
}

async function persistBlueprintMedia(section, key, fields) {
  if (!sessionId.value) return
  try { await api.value.saveBlueprintMedia(sessionId.value, { [section]: { [key]: fields } }) }
  catch { ElMessage.warning('图片已存本地，云端写入失败，刷新后可能丢失，请重新生成') }
}

// 同一角色的不同形态：复制为新人物卡，编辑外貌后各自生成三视图。
function cloneCharacterVariant({ key }) {
  const source = (blueprint.value?.characters || []).find(item => item.key === key)
  if (!source) return
  const clone = {
    ...source,
    name: `${source.name}（${source.role ? source.role.slice(0, 8) : '新形态'}）`,
    key: `${source.key}-v${(blueprint.value.characters || []).filter(item => item.name.startsWith(source.name)).length}`,
    threeViewUrls: {},
    portraitUrl: '',
    color: source.color
  }
  blueprint.value.characters.push(clone)
  persistBlueprintMedia('characters', clone.key, { name: clone.name, role: clone.role })
  ElMessage.success(`已复制「${source.name}」为新人物「${clone.name}」，编辑外貌后单独生成三视图`)
}

function openModal(kind, key = '') {
  modalKind.value = kind
  modalKey.value = key
  modalOpen.value = true
}

async function regenerate(section, instruction = '', key = '') {
  if (!hasDraft.value || regenerating.value || busySection.value) return
  if (blueprint.value.status === 'confirmed') { ElMessage.info('资料已确认，请到工作台修改'); return }
  if (quota.value < MIN_POINTS_PER_EPISODE) {
    ElMessage.warning(quotaTip(quota.value))
    openPanel?.('recharge')
    return
  }
  busySection.value = section
  regenerating.value = section === 'all' ? 'all' : 'section'
  error.value = ''
  try {
    const result = await api.value.generateStream('blueprint/regenerate', {
      sessionId: sessionId.value, section, key: key || undefined, instruction: instruction || undefined
    })
    if (!result?.blueprint) throw new Error('整理响应缺少作品资料')
    blueprint.value = normalizeBlueprint(result.blueprint)
    ElMessage.success(instruction ? `AI 已按「${instruction}」重新整理${sectionLabel(section)}` : `AI 已重新整理${sectionLabel(section)}`)
  } catch (failure) {
    ElMessage.warning(failure?.message || '整理失败，请稍后重试')
    if (failure?.status || failure?.code) await handleError(failure)
  } finally {
    busySection.value = ''
    regenerating.value = ''
  }
}

async function regenerateAll() {
  if (!hasDraft.value || regenerating.value || busySection.value) return
  try {
    await ElMessageBox.confirm('将用新生成的资料替换当前全部内容，人物与物品条目会重新整理。是否继续？', '重新生成全部资料', { confirmButtonText: '重新生成', cancelButtonText: '取消', type: 'warning' })
  } catch { return }
  await regenerate('all')
}

function regenerateModal(instruction) {
  return regenerate(modalSection.value, instruction, modalKey.value)
}
const modalSection = computed(() => ({ story: 'storyCore', world: 'world', character: 'characters', characters: 'characters', item: 'items', items: 'items' })[modalKind.value] || 'storyCore')
const sectionLabel = section => ({ storyCore: '故事核心', world: '世界与规则', characters: '主要人物', items: '关键物品', outline: '作品大纲', all: '全部资料', relations: '人物关系' })[section] || '资料'

async function confirm(withShell) {
  if (!hasDraft.value || busy.value) return
  busy.value = true
  busyStep.value = '正在创建作品…'
  error.value = ''
  try {
    const workId = await ensureWork()
    // 已在建壳失败后重试时，createdWorkId 会复用：跳过重复创建，只补第 1 章。
    if (withShell) await ensureFirstChapter(workId)
    clearDraft()
    ElMessage.success(withShell ? '作品已创建，进入工作台创作第 1 章' : '作品已创建，可在大纲页新建章节')
    await router.replace({
      path: `/works/${workId}/studio`,
      query: withShell ? { view: 'chapter', chapter: '1', tab: 'summary' } : { view: 'outline' }
    })
  } catch (failure) {
    error.value = createdWorkId.value
      ? `作品已创建，后续步骤失败。${failure.message || '请重试'}`
      : (failure.message || '创建作品失败，请稍后重试')
    if (failure?.status) await handleError(failure)
  } finally {
    busyStep.value = ''
    busy.value = false
  }
}

/** 确认资料并创建作品（幂等：已创建过就直接复用编号）。 */
async function ensureWork() {
  if (createdWorkId.value) return createdWorkId.value
  const confirmed = await api.value.confirmBlueprint(sessionId.value)
  const workId = confirmed?.workId
  if (!workId) throw new Error('作品创建失败，响应缺少作品编号')
  createdWorkId.value = workId
  blueprint.value = { ...blueprint.value, status: 'confirmed' }
  return workId
}

/**
 * 确认资料后一次生成整季：后端按已确认资料生成 N 集事件卡并直接入队，
 * 之后每集正文、验收与摘要都在后台跑，创作台展示进度。
 */
async function confirmBatch() {
  if (!hasDraft.value || busy.value || regenerating.value) return
  const count = Math.min(Math.max(Number(batchEpisodes.value) || 0, 1), maxBatch)
  batchEpisodes.value = count
  if (quota.value < MIN_POINTS_PER_EPISODE) {
    ElMessage.warning(quotaTip(quota.value))
    openPanel?.('recharge')
    return
  }
  busy.value = true
  busyStep.value = '正在创建作品…'
  error.value = ''
  let workId = null
  try {
    workId = await ensureWork()
    busyStep.value = `正在生成 ${count} 集事件卡…`
    const progress = await api.value.kickoffGenJob(workId, { episodes: count })
    if (!progress?.jobId) throw new Error('提交响应缺少任务编号')
    window.dispatchEvent(new Event('gen-jobs-changed'))
    clearDraft()
    ElMessage.success(`已提交 ${progress.total || count} 集，AI 正在后台逐集生成`)
    await router.replace({
      path: `/works/${workId}/studio`,
      query: { view: 'chapter', chapter: '1', tab: 'summary', job: String(progress.jobId) }
    })
  } catch (failure) {
    error.value = createdWorkId.value
      ? `作品已创建，但一键生成未提交成功。${failure.message || '请稍后重试'}`
      : (failure.message || '一键生成失败，请稍后重试')
    if (failure?.status || failure?.code) await handleError(failure)
    // 作品已建好时不要卡在资料页：进工作台后可重新发起。
    if (workId) await router.replace({ path: `/works/${workId}/studio`, query: { view: 'outline' } })
  } finally {
    busyStep.value = ''
    busy.value = false
  }
}

/**
 * 确认资料后保证第 1 章有可用的标题与概要：
 * 1. 第 1 章已有非空 summary → 直接复用，不再调用 AI（避免重复扣费）；
 * 2. 否则让 AI 依据作品资料生成章节草稿，写入概要并落本章人物/物品/关系；
 * 3. AI 失败不阻断进入工作台：提示后兜底建一个空壳第 1 章。
 */
async function ensureFirstChapter(workId) {
  const existing = await firstChapter(workId)
  if (existing?.summary?.trim()) return existing
  busyStep.value = '正在生成第 1 章概要…'
  let draft = null
  try {
    const result = await api.value.generateStream('chapter-draft', { workId, chapterNo: 1 })
    if (!result?.draft) throw new Error('生成响应缺少章节草稿')
    draft = result.draft
  } catch (failure) {
    if (failure?.status || failure?.code) await handleError(failure)
    ElMessage.warning(`第 1 章概要生成失败，已先建好空白章节。${failure?.message || '可在工作台重新整理'}`)
  }
  busyStep.value = draft ? '正在保存第 1 章概要…' : '正在创建第 1 章…'
  const title = String(draft?.title || '').trim().slice(0, 100) || existing?.chapterTitle || '第 1 章'
  const summary = String(draft?.summary || '').slice(0, 500)
  try {
    const saved = await api.value.saveChapter(workId, {
      chapterId: existing?.chapterId || undefined,
      chapterNo: existing?.chapterId ? undefined : 1,
      chapterTitle: title,
      content: existing?.chapterId ? undefined : '',
      summary
    })
    // 后端更新章节返回 AppApiResponse<Void>（data 为 null），只有新建才一定有 chapterId。
    const chapterId = existing?.chapterId || saved?.chapterId
    if (!chapterId) throw new Error('章节保存响应缺少编号')
    if (draft) {
      try {
        await api.value.saveChapterMeta(workId, 1, { cast: draft.cast, items: draft.items, edges: draft.edges, aiSummary: summary, source: 'ai' })
      } catch (failure) {
        ElMessage.warning(`第 1 章已创建，本章资料保存失败，可在工作台重新整理。${failure?.message || ''}`)
      }
    }
    return { chapterId }
  } catch (failure) {
    // 并发或重试场景下第 1 章可能已被别处建好，别让用户卡在资料确认页。
    const current = await firstChapter(workId)
    if (current) return current
    throw failure
  }
}

async function firstChapter(workId) {
  const detail = await api.value.getWork(workId, { includeChapterContent: false })
  return detail?.chapters?.find(chapter => Number(chapter.chapterNo) === 1) || null
}

async function load() {
  const id = sessionId.value
  blueprint.value = null
  createdWorkId.value = null
  error.value = ''
  loading.value = Boolean(id)
  if (!id) return
  const stored = takeDraft()
  const storedSetup = stored?.setup && String(stored.sessionId ?? '') === id ? stored.setup : null
  const fallbackTitle = storedSetup?.title || '未命名作品'
  try {
    const result = await api.value.getBlueprint(id)
    if (id !== sessionId.value) return
    if (!result?.blueprint) throw new Error('该会话没有可确认的作品资料')
    title.value = result.title || fallbackTitle
    blueprint.value = normalizeBlueprint({ ...result.blueprint, status: result.status })
    batchEpisodes.value = Math.min(Math.max(Number(blueprint.value.planEpisodes) || 12, 1), maxBatch)
    createdWorkId.value = result.workId || null
  } catch (failure) {
    if (id !== sessionId.value) return
    // 读取接口暂不可用（样例环境/网络抖动）时，用起稿页交接过来的本机快照兜底，保证确认按钮可用。
    const local = readBlueprint(id)
    if (local) {
      title.value = fallbackTitle
      blueprint.value = local
      batchEpisodes.value = Math.min(Math.max(Number(local.planEpisodes) || 12, 1), maxBatch)
      error.value = `读取作品资料失败，已先显示本机保存的资料，进入工作台时会重新校验。${failure?.message || ''}`
      return
    }
    error.value = failure?.message || '读取作品资料失败'
    if (failure?.status || failure?.code) await handleError(failure)
  } finally {
    if (id === sessionId.value) loading.value = false
  }
}

async function loadQuota() {
  if (!api.value?.getAiQuota || !user.value?.userId) return
  try { quota.value = (await api.value.getAiQuota(user.value.userId)).available }
  catch { quota.value = null }
}

onMounted(() => {
  load()
  loadQuota()
  window.addEventListener('recharge-success', loadQuota)
})
watch(sessionId, load)
onBeforeUnmount(() => window.removeEventListener('recharge-success', loadQuota))
</script>
<style scoped>
.blue-empty-block { padding: 48px 24px; text-align: center; border: 1px dashed var(--rule-2); background: var(--paper-2); }
.blue-empty-block h2 { font-size: 20px; margin-bottom: 8px; }
.blue-empty-block p { margin: 0 0 18px; color: var(--ink-3); font-size: 13px; }
.batch-field { display: inline-flex; align-items: center; gap: 6px; margin-right: auto; font-size: 13px; color: var(--ink-2); }
.batch-field input {
  width: 68px; padding: 6px 8px; border: 1px solid var(--rule-2); border-radius: 4px;
  background: #fff; font-size: 13px; color: var(--ink);
}
</style>
