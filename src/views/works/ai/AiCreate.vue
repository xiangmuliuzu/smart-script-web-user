<template>
  <section class="v3-scope ai-create-scope" aria-label="创作 · AI 起稿">
    <div class="page">
      <div class="ai-page">
        <header class="ai-head">
          <button type="button" class="back-icon-btn" aria-label="返回工作台" title="返回工作台" @click="goWorks"><el-icon aria-hidden="true"><Back /></el-icon></button>
          <div class="ai-head-copy">
            <div class="ai-title-row">
              <h1>创作 · AI 起稿</h1>
              <div class="ai-credit">
                <span>积分</span><b>{{ quota === null ? '—' : quota }}</b>
                <button type="button" @click="openRecharge">充值</button>
              </div>
            </div>
            <p>先确定作品设定，再让 AI 生成可逐项确认的作品资料。</p>
          </div>
          <ol class="steps" aria-label="创作步骤">
            <li><button type="button" class="step-btn active" aria-current="step">一 作品设定</button></li>
            <li aria-hidden="true"><i></i></li>
            <li><button type="button" class="step-btn" :disabled="!canOpenBlueprint" @click="goBlueprintStep">二 资料确认</button></li>
            <li aria-hidden="true"><i></i></li>
            <li><button type="button" class="step-btn" :disabled="!canOpenStudio" @click="goStudioStep">三 进入工作台</button></li>
          </ol>
        </header>

        <div class="ai-body">
          <form class="sheet" novalidate @submit.prevent="onSubmit">
            <div class="sheet-title">
              <h2>作品设定</h2>
              <p>AI 只根据这些设定整理资料，不会在此直接生成章节。</p>
            </div>
            <div class="setup-tabs" role="tablist" aria-label="设定页次">
              <button v-for="(label, index) in setupPages" :key="label" type="button" role="tab" class="setup-tab" :class="{ active: setupPage === index }" :aria-selected="setupPage === index" :disabled="formLocked" @click="setupPage = index">{{ label }}</button>
            </div>
            <div class="register">
              <template v-if="setupPage === 0">
              <label class="reg-row">
                <span class="reg-key">书名 <em aria-hidden="true">*</em></span>
                <input v-model="setup.title" class="reg-title" maxlength="100" required placeholder="例如：深夜频率" aria-label="书名" :disabled="formLocked" />
              </label>
              <label class="reg-row">
                <span class="reg-key">故事灵感 <em aria-hidden="true">*</em></span>
                <textarea v-model="setup.idea" rows="4" maxlength="2000" required placeholder="一句话讲清人物、冲突与悬念，例如：一位深夜电台主播在听众留言里听到了十年前的自己。" aria-label="故事灵感" :disabled="formLocked" />
              </label>
              </template>
              <template v-if="setupPage === 1">
              <div class="reg-row">
                <span class="reg-key">题材</span>
                <div class="reg-inline genre-field">
                  <el-select
                    v-model="setup.genre"
                    filterable
                    allow-create
                    default-first-option
                    :reserve-keyword="false"
                    aria-label="题材"
                    placeholder="选择常用题材，或直接输入自定义题材"
                    :disabled="formLocked"
                    @change="setup.genre = String(setup.genre || '').slice(0, 20)"
                  >
                    <el-option v-for="genre in genres" :key="genre" :label="genre" :value="genre" />
                  </el-select>
                  <span class="reg-hint">可下拉选择，也可自行输入（最多 20 字）</span>
                </div>
              </div>
              <label class="reg-row">
                <span class="reg-key">计划集数</span>
                <div class="reg-inline episode-field">
                  <select v-model.number="setup.episodes" aria-label="计划集数" :disabled="generating">
                    <option v-for="n in 50" :key="n" :value="n">{{ n }}</option>
                  </select>
                  <span class="reg-hint">全季结束集数，1–50；不是本次生成数量</span>
                </div>
              </label>
              </template>
              <template v-if="setupPage === 2">
              <label class="reg-row">
                <span class="reg-key">你的要求</span>
                <textarea v-model="setup.prompt" rows="3" maxlength="1000" placeholder="第一集就出现异常线索。人物对白自然，结尾保留一个能推动下一集的悬念。" aria-label="你的要求" :disabled="formLocked" />
              </label>
              <label class="reg-row">
                <span class="reg-key">模型</span>
                <select v-model="setup.model" aria-label="模型" :disabled="formLocked">
                  <option value="">默认模型</option>
                  <option v-for="option in modelOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
                </select>
              </label>
              <div v-if="advanced" class="reg-row">
                <span class="reg-key">导演 Skill</span>
                <div class="skill-pick">
                  <select v-model="setup.skillId" aria-label="导演 Skill" :disabled="formLocked">
                    <option value="">默认导演</option>
                    <option v-for="skill in skills" :key="skill.id" :value="skill.id">{{ skill.skillName }}</option>
                  </select>
                  <button v-if="setup.skillId" class="btn quiet skill-view" type="button" :disabled="formLocked" @click="skillDialogOpen = true">查看/编辑内容</button>
                </div>
              </div>
              </template>
            </div>
            <button v-if="setupPage === 2" class="advanced-toggle" type="button" :aria-expanded="advanced" @click="advanced = !advanced">
              {{ advanced ? '收起高级参数' : '高级参数：导演 Skill / 模型' }}
            </button>
            <p v-if="error" class="note bad" role="alert">{{ error }}</p>
            <p v-if="skillError || modelError" class="cost">{{ skillError || modelError }}</p>
            <footer class="sheet-foot">
              <small>{{ quotaText }}。生成作品资料将按实际 token 扣积分。</small>
              <button v-if="quota < MIN_POINTS_PER_EPISODE" class="btn quiet" type="button" @click="openRecharge">充值</button>
              <button class="btn quiet" type="button" @click="openHistory">AI 使用记录<span v-if="historyCount">（{{ historyCount }}）</span></button>
              <button v-if="setupPage > 0" class="btn quiet" type="button" :disabled="formLocked" @click="prevSetupPage">← 上一步</button>
              <button v-if="setupPage < 2" class="btn" type="button" :disabled="formLocked" @click="nextSetupPage">下一步 →</button>
              <button v-else class="btn" type="submit" :disabled="formLocked || !canCreate">{{ generating ? '正在生成作品资料…' : job?.status === 'failed' ? '重试生成 →' : '生成作品资料 →' }}</button>
            </footer>
          </form>

          <aside class="ai-side" aria-label="创作流程">
            <h3>创作流程</h3>
            <p>资料确认后可以让 AI 一次生成最多 50 集（事件卡+正文+验收），也可以进入工作台逐章生成。</p>
            <ol>
              <li><b>1</b><span><strong>填写设定</strong><br />确定故事方向与创作要求</span></li>
              <li><b>2</b><span><strong>确认资料</strong><br />逐张查看故事核心、世界规则、人物与物品</span></li>
              <li><b>3</b><span><strong>生成整季</strong><br />填集数一键生成，或进工作台逐章创作</span></li>
            </ol>
            <div v-if="generating" class="progress-list" role="status" aria-live="polite">
              <span v-for="stage in stages" :key="stage.key" class="progress-stage" :data-state="stage.state">
                <span v-if="stage.state === 'active'" class="spinner" role="img" aria-label="生成中"></span>
                <span v-else class="progress-mark" aria-hidden="true">{{ stage.state === 'done' ? '✓' : '·' }}</span>
                {{ stage.label }}
              </span>
            </div>
            <div class="notice">作品资料会作为工作台里每一章创作的共同上下文。</div>
          </aside>
        </div>
      </div>
    </div>

    <PortalLayer v-model="historyOpen" title="AI 使用记录">
      <div class="panel-content">
        <LoadState :pending="historyLoading" :error="historyError" :retry="loadHistory" :empty="!historyLoading && !historyError && !historyGroups.length" empty-text="还没有 AI 生成记录" />
        <ul v-if="historyGroups.length" class="usage-list">
          <li v-for="group in historyGroups" :key="group.key" class="usage-group">
            <div class="usage-head" role="button" tabindex="0" @click="toggleHistory(group.key)" @keydown.enter="toggleHistory(group.key)">
              <span class="usage-type">{{ group.records.length > 1 ? '一次创作' : group.records[0].typeLabel }}</span>
              <b>{{ group.title }}</b>
              <small>{{ usageSummary(group) }} · {{ dateText(group.createdAt) }}</small>
              <button class="usage-del" type="button" :disabled="deletingHistory" @click.stop="removeHistory(group)">删除</button>
            </div>
            <ul v-if="historyExpanded.has(group.key)" class="usage-detail">
              <li v-for="record in group.records" :key="record.recordId">
                <span class="usage-type">{{ record.typeLabel }}</span>
                <b>{{ record.title }}</b>
                <small>{{ record.tokens == null ? '—' : record.tokens + ' token' }} · {{ dateText(record.createdAt) }}</small>
                <p class="usage-io"><em>输入</em><span>{{ record.input || '（无）' }}</span></p>
                <p class="usage-io"><em>输出</em><span>{{ record.output || '（无）' }}</span></p>
              </li>
            </ul>
          </li>
        </ul>
        <el-pagination v-if="historyCount > 10" v-model:current-page="historyPage" :page-size="10"
          :total="historyCount" layout="prev, pager, next" @current-change="loadHistory" />
      </div>
    </PortalLayer>
    <AiSkillFilesDialog
      v-model="skillDialogOpen"
      :skill-id="setup.skillId"
      :skill-name="skillNameOf(setup.skillId)"
    />
  </section>
</template>
<script setup>
import { Back } from '@element-plus/icons-vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { isAuthFailure } from '../../../auth.js'
import { usePortal } from '../../../utils/portal.js'
import { quotaTip, dateText, MIN_POINTS_PER_EPISODE } from '../../../utils/creator.js'
import { groupAiRecords } from '../../../api/creator.js'
import { stashDraft, takeDraft, writeBlueprint } from '../../../composables/useBlueprint.js'
import PortalLayer from '../../../components/PortalLayer.vue'
import AiSkillFilesDialog from '../../../components/ai/AiSkillFilesDialog.vue'
import LoadState from '../../../components/LoadState.vue'
import '../../../assets/styles/studio.css'

const { api, user, canCreate, goWorks, openPanel, handleError } = usePortal()
const router = useRouter()
const route = useRoute()

const genres = ['都市悬疑', '都市情感', '玄幻冒险', '古装权谋', '科幻未来', '青春校园']
// 计划集数＝全季结束集数，由作者在作品设定里确定；单集时长仍按 2 分钟兜底。
const setup = reactive({ title: '', idea: '', genre: '都市悬疑', episodes: 12, prompt: '', skillId: '', model: '' })
// 设定三页轮播（与 APP 一致）：作品 → 题材与集数 → 创作要求，页签可直接点选跳转。
const setupPages = ['1 · 作品', '2 · 题材与集数', '3 · 创作要求']
const setupPage = ref(0)
const advanced = ref(false)
const submitting = ref(false)
const checkingJob = ref(false)
const job = ref(null)
const generationId = computed(() => /^\d+$/.test(String(route.query.generation ?? '')) ? String(route.query.generation) : '')
const generating = computed(() => submitting.value || job.value?.status === 'generating')
const formLocked = computed(() => generating.value || checkingJob.value)
const currentSessionId = computed(() => /^\d+$/.test(String(route.query.sessionId ?? '')) ? String(route.query.sessionId) : '')
const reachedSession = ref(null)
const canOpenBlueprint = computed(() => !formLocked.value && Boolean(reachedSession.value))
const canOpenStudio = computed(() => canOpenBlueprint.value && Boolean(reachedSession.value?.workId))
const error = ref('')
const quota = ref(null)
const skills = ref([])
const skillDialogOpen = ref(false)
const skillNameOf = id => skills.value.find(skill => String(skill.id) === String(id))?.skillName || ''
const skillError = ref('')
const modelChannels = ref([])
const modelError = ref('')
const historyOpen = ref(false)
const historyLoading = ref(false)
const historyError = ref('')
const historyRecords = ref([])
const historyPage = ref(1)
const historyCount = ref(0)
const historyExpanded = ref(new Set())
const deletingHistory = ref(false)
let historyRequest = 0

const STAGES = [
  { key: 'story', label: '故事核心' },
  { key: 'world', label: '世界规则' },
  { key: 'characters', label: '主要人物' },
  { key: 'items', label: '关键物品' },
  { key: 'outline', label: '三幕大纲' }
]
const stages = computed(() => {
  const current = Math.max(0, STAGES.findIndex(stage => stage.key === job.value?.stage))
  return STAGES.map((stage, index) => ({ ...stage, state: index < current ? 'done' : index === current ? 'active' : 'pending' }))
})

const modelOptions = computed(() => (modelChannels.value || []).flatMap(channel =>
  (channel.models || []).map(model => ({ value: model, label: `${channel.channelName} · ${model}${model === channel.defaultModel ? '（默认）' : ''}` }))
))
const quotaText = computed(() => quota.value === null ? '剩余积分 —' : `剩余 ${Number(quota.value) || 0} 积分`)

function openRecharge() { openPanel?.('recharge') }

async function loadQuota() {
  if (!api.value?.getAiQuota || !user.value?.userId) return
  try { quota.value = (await api.value.getAiQuota(user.value.userId)).available }
  catch (failure) { if (failure.message?.includes('积分不足')) quota.value = 0; else await handleError(failure) }
}

async function loadSkills() {
  if (!api.value?.listAiSkills) return
  try {
    // 起稿只写剧本，分镜类导演( skillType=storyboard )不属于这里的「导演」。
    skills.value = (await api.value.listAiSkills()).filter(skill => !skill.skillType || skill.skillType === 'write')
  } catch (failure) { skillError.value = `导演列表暂不可用：${failure.message || '请稍后重试'}` }
}

async function loadModels() {
  if (!api.value?.listAiModels) return
  try { modelChannels.value = await api.value.listAiModels() }
  catch (failure) { modelError.value = `模型列表暂不可用，将使用默认模型：${failure.message || ''}` }
}

async function loadHistory() {
  const run = ++historyRequest
  historyLoading.value = true; historyError.value = ''
  historyExpanded.value = new Set()
  try {
    const result = await api.value.listAiRecordsPage({ page: historyPage.value, pageSize: 10 })
    if (run !== historyRequest) return
    historyRecords.value = result.list
    historyCount.value = result.total
  } catch (failure) {
    if (run === historyRequest) historyError.value = failure.message || '记录加载失败'
  } finally { if (run === historyRequest) historyLoading.value = false }
}

function openHistory() { historyPage.value = 1; historyOpen.value = true; loadHistory() }

// 同一作品（work_id 相同）的多次调用合成一条，展开看每次调用的输入输出。
const historyGroups = computed(() => groupAiRecords(historyRecords.value))

function toggleHistory(key) {
  const next = new Set(historyExpanded.value)
  next.has(key) ? next.delete(key) : next.add(key)
  historyExpanded.value = next
}

function usageSummary(group) {
  const calls = group.records.length > 1 ? `${group.count} 次调用 · ` : ''
  const tokens = group.tokens ? `${group.tokens} token` : '—'
  return `${calls}${tokens}`
}

async function removeHistory(group) {
  if (deletingHistory.value) return
  const recordIds = group.records.map(record => record.recordId).filter(Boolean)
  if (!recordIds.length) return
  try {
    await ElMessageBox.confirm(
      `删除「${group.title}」的 ${recordIds.length} 条 AI 生成记录？删除后无法恢复，已生成的作品和章节不受影响。`,
      '确认删除记录',
      { type: 'warning' }
    )
  } catch {
    return
  }
  deletingHistory.value = true
  try {
    await api.value.deleteAiRecords(recordIds)
    historyRecords.value = historyRecords.value.filter(record => !recordIds.includes(record.recordId))
    historyCount.value = Math.max(0, historyCount.value - recordIds.length)
    ElMessage.success(`已删除 ${recordIds.length} 条记录`)
  } catch (failure) {
    await handleError(failure)
  } finally {
    deletingHistory.value = false
  }
}

function validateWorks() {
  const title = setup.title.trim()
  if (!title) return '请输入书名'
  if (title.length > 100) return '书名最多 100 字'
  const idea = setup.idea.trim()
  if (idea.length < 10) return '故事灵感请至少写 10 个字'
  if (idea.length > 2000) return '故事灵感最多 2000 字'
  return ''
}

function validateEpisodes() {
  const episodes = Number(setup.episodes)
  if (!Number.isInteger(episodes) || episodes < 1 || episodes > 50) return '计划集数请填写 1–50 的整数'
  return ''
}

function validatePage(page) {
  if (page === 0) return validateWorks()
  if (page === 1) return validateEpisodes()
  return ''
}

function nextSetupPage() {
  if (formLocked.value) return
  const invalid = validatePage(setupPage.value)
  if (invalid) { error.value = invalid; return }
  error.value = ''
  setupPage.value = Math.min(2, setupPage.value + 1)
}

function prevSetupPage() {
  if (!formLocked.value) setupPage.value = Math.max(0, setupPage.value - 1)
}

// 回车提交：前两页先翻页，第三页才真正生成。
function onSubmit() {
  if (setupPage.value < 2) nextSetupPage()
  else generate()
}

async function generate() {
  if (formLocked.value) return
  error.value = ''
  const invalidPage = [0, 1].find(page => validatePage(page))
  if (invalidPage !== undefined) { setupPage.value = invalidPage; error.value = validatePage(invalidPage); return }
  if (!canCreate.value) { error.value = '请先完成实名认证'; return }
  if (quota.value < MIN_POINTS_PER_EPISODE) { error.value = quotaTip(quota.value); return }
  const origin = route.fullPath
  submitting.value = true
  try {
    const result = await api.value.startBlueprintJob({
      title: setup.title.trim(),
      inspiration: setup.idea.trim(),
      genre: setup.genre,
      episodes: Number(setup.episodes),
      prompt: setup.prompt.trim(),
      skillId: setup.skillId || undefined,
      model: setup.model || undefined,
      sessionId: job.value?.status === 'failed' ? generationId.value : undefined
    })
    if (!result?.sessionId) throw new Error('提交响应缺少起稿任务编号')
    window.dispatchEvent(new Event('blueprint-jobs-changed'))
    if (!mounted || origin !== route.fullPath) return
    const id = String(result.sessionId)
    if (id === generationId.value) refreshJob(id)
    else await router.replace({ path: '/works/create/ai', query: { generation: id } })
  } catch (failure) {
    if (!mounted || origin !== route.fullPath) return
    error.value = failure?.message || '生成失败，请稍后重试'
    if (isAuthFailure(failure)) await handleError(failure)
  } finally {
    submitting.value = false
    window.dispatchEvent(new CustomEvent('points-changed'))
  }
}

let mounted = true
let jobVersion = 0
let jobTimer

function refreshJob(id) {
  clearTimeout(jobTimer)
  const version = ++jobVersion
  job.value = id && submitting.value ? { status: 'generating' } : null
  checkingJob.value = Boolean(id)
  if (id) pollJob(id, version)
}

async function pollJob(id, version) {
  let retry = false
  try {
    const result = await api.value.getBlueprintJob(id)
    if (version !== jobVersion || id !== generationId.value) return
    if (!result?.status) throw new Error('暂时无法读取起稿任务')
    const firstRead = !job.value?.setup
    job.value = result
    if (firstRead && result.setup) {
      const { title, inspiration, genre, prompt, skillId, model } = result.setup
      Object.assign(setup, { title, idea: inspiration || '', genre: genre || '', prompt: prompt || '', skillId: skillId || '', model: model || '' })
    }
    error.value = ''
    if (result.status === 'generating') retry = true
    if (result.status === 'failed') error.value = result.error || '作品资料生成失败，请重试'
    if (result.status === 'draft') {
      stashDraft({ sessionId: id, setup: { ...setup } })
      if (result.blueprint) writeBlueprint(id, result.blueprint)
      ElMessage.success('作品资料已生成，请逐项确认')
      await router.replace({ path: '/works/create/ai/blueprint', query: { sessionId: id } })
    }
    if (result.status === 'confirmed' && result.workId) await router.replace(`/works/${result.workId}/studio`)
  } catch (failure) {
    if (version !== jobVersion) return
    error.value = failure?.message || '暂时无法读取起稿任务'
    if (isAuthFailure(failure)) await handleError(failure)
    else retry = ![403, 404].includes(failure?.code) && ![403, 404].includes(failure?.status)
  } finally {
    if (version === jobVersion) {
      checkingJob.value = retry && !job.value
      if (retry && mounted) jobTimer = setTimeout(() => pollJob(id, version), 2500)
    }
  }
}

function goBlueprintStep() {
  if (!canOpenBlueprint.value) return
  const sessionId = currentSessionId.value
  stashDraft({ sessionId, setup: { ...setup } })
  return router.push({ path: '/works/create/ai/blueprint', query: { sessionId } })
}

function goStudioStep() {
  if (canOpenStudio.value) return router.push(`/works/${reachedSession.value.workId}/studio`)
}

onMounted(() => {
  const stored = takeDraft()
  if (stored?.setup && currentSessionId.value && String(stored.sessionId) === currentSessionId.value) Object.assign(setup, stored.setup)
  loadQuota(); loadSkills(); loadModels()
  window.addEventListener('recharge-success', loadQuota)
  window.addEventListener('points-changed', loadQuota)
  refreshJob(generationId.value)
})
watch(generationId, refreshJob)
watch(currentSessionId, async (id, _, onCleanup) => {
  reachedSession.value = null
  if (!id) return
  let active = true
  onCleanup(() => { active = false })
  try {
    const result = await api.value.getBlueprint(id)
    if (active && result?.blueprint && ['draft', 'confirmed'].includes(result.status)) {
      reachedSession.value = { workId: result.status === 'confirmed' ? result.workId : null }
    }
  } catch (failure) {
    if (active && isAuthFailure(failure)) await handleError(failure)
  }
}, { immediate: true })
onBeforeUnmount(() => {
  mounted = false
  ++jobVersion
  clearTimeout(jobTimer)
  window.removeEventListener('recharge-success', loadQuota)
  window.removeEventListener('points-changed', loadQuota)
})
</script>
<style scoped>
.skill-pick { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
/* 计划集数：只允许下拉选择 1–50，避免手填越界。 */
.episode-field select { width: 96px; min-width: 96px; text-align: center; }
.genre-field :deep(.el-select) { width: 100%; }
/* studio.css 的 .reg-row input 规则会命中 el-select 内部输入框，覆盖掉已选值；这里复位。 */
.genre-field :deep(.el-select__wrapper) {
  min-height: 43px;
  padding: 0 12px;
  border: 1px solid var(--rule-2);
  border-radius: 2px;
  background: #fff;
  box-shadow: none;
  font-size: 13px;
}
.genre-field :deep(.el-select__wrapper.is-focused) {
  border-color: var(--indigo-dim);
  box-shadow: 0 0 0 3px var(--indigo-wash);
}
.genre-field :deep(.el-select__wrapper input) {
  width: 100%;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  font-size: 13px;
  color: var(--ink);
}
.genre-field :deep(.el-select__placeholder) { color: var(--ink-3); }
.genre-field :deep(.el-select__placeholder.is-transparent) { color: var(--ink-3); }
.skill-pick select { flex: 1 1 160px; min-width: 0; }
.skill-pick button.skill-view { flex: 0 0 auto; padding: 0 12px; height: 34px; border: 1px solid #c9d3e0; border-radius: 6px; background: #fff; color: #2c5c8f; font-size: 13px; cursor: pointer; white-space: nowrap; }
.skill-pick button.skill-view:hover:not(:disabled) { border-color: #2c5c8f; background: #f4f8fd; }
.skill-pick button.skill-view:disabled { color: #9aa7b6; cursor: not-allowed; }
.skill-view { flex: 0 0 auto; white-space: nowrap; }
.progress-stage { display: flex; align-items: center; gap: 6px; }
.progress-mark { flex: 0 0 12px; text-align: center; }
.progress-stage .spinner { flex: none; border-color: rgb(255 255 255 / .27); border-top-color: currentColor; }
@media (prefers-reduced-motion: reduce) {
  .progress-stage .spinner { animation: none; }
}
.ai-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.ai-credit {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: 1px solid #d8c9a8;
  border-radius: 4px;
  background: #fffaf0;
  overflow: hidden;
}
.ai-credit span { padding-left: 10px; color: #8a6a35; font-size: 12px; }
.ai-credit b { color: #7a4f0d; font-size: 16px; font-variant-numeric: tabular-nums; }
.ai-credit button {
  align-self: stretch;
  margin-left: 4px;
  padding: 4px 12px;
  border: 0;
  border-left: 1px solid #d8c9a8;
  background: var(--indigo);
  color: #fff;
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.ai-credit button:hover { background: #274f70; }
.usage-list { list-style: none; margin: 0; padding: 0; }
.usage-list > li { padding: 11px 0; border-bottom: 1px solid var(--rule); font-size: 12.5px; }
.usage-list b { display: block; margin: 3px 0; font-family: var(--serif); font-weight: 600; color: var(--ink); overflow-wrap: anywhere; }
.usage-list small { color: var(--ink-3); font-size: 11px; }
.usage-head { display: flex; align-items: baseline; gap: 8px; cursor: pointer; }
.usage-head b { flex: 1; min-width: 0; }
.usage-del { border: 0; background: none; color: var(--ink-3); font-size: 11.5px; cursor: pointer; padding: 0; }
.usage-del:hover:not(:disabled) { color: #c0392b; }
.usage-del:disabled { opacity: .5; cursor: default; }
.usage-detail { list-style: none; margin: 8px 0 0; padding: 0 0 0 10px; border-left: 2px solid var(--rule-2); }
.usage-detail li { padding: 7px 0; border-bottom: 1px dashed var(--rule); font-size: 12px; }
.usage-detail li:last-child { border-bottom: 0; }
.usage-io { margin: 4px 0 0; color: var(--ink-3); font-size: 11.5px; line-height: 1.6; }
.usage-io em { font-style: normal; color: var(--ink-3); margin-right: 6px; }
.usage-io span { display: block; max-height: 92px; overflow: auto; white-space: pre-wrap; color: var(--ink); overflow-wrap: anywhere; }
.usage-type { display: inline-block; padding: 1px 7px; border: 1px solid var(--rule-2); border-radius: 2px; color: var(--indigo); font-size: 11px; }
</style>
