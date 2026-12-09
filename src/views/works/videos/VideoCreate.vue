<template>
  <div class="work-page video-create-page">
    <header class="create-bar">
      <button type="button" class="btn quiet sm" @click="goList">← 返回视频合集</button>
      <span class="cost">{{ createBarNote }}</span>
      <button v-if="mode === 'ai' && createMode" type="button" class="btn quiet sm" @click="resetCreateMode">换一种创作方式</button>
    </header>

    <ol v-if="steps.length" class="video-steps" :style="{ '--step-count': steps.length }" :aria-label="mode === 'upload' ? '上传步骤' : '生成步骤'">
      <li v-for="(item, index) in steps" :key="item.key" :data-state="stepState(index + 1)" :aria-current="step === index + 1 ? 'step' : null">
        <span class="step-no" aria-hidden="true">{{ step > index + 1 ? '✓' : index + 1 }}</span>
        <span class="step-copy"><b>{{ item.label }}</b><small>{{ item.note }}</small></span>
      </li>
    </ol>

    <section v-if="mode === 'ai' && !createMode" class="create-step" aria-label="选择创作方式">
      <header class="step-head">
        <h1>选择创作方式</h1>
        <p>可以从已有剧本的分镜生成视频，也可以不依赖任何剧本、分镜与资产，只写提示词自由创作。</p>
      </header>
      <div class="mode-picks">
        <button type="button" class="mode-pick" @click="chooseMode('storyboard')">
          <b>从现有分镜创作</b>
          <small>选择剧本与分镜，沿用分镜原文、章节与人物资产生成视频，归入作品合集。</small>
          <span class="mode-tag">一个分镜一条视频</span>
        </button>
        <button type="button" class="mode-pick" @click="chooseMode('prompt')">
          <b>自己创作</b>
          <small>不使用剧本、分镜与人物资产，只按你写的提示词生成一条独立成片。</small>
          <span class="mode-tag">只提供提示词</span>
        </button>
      </div>
    </section>

    <section v-else-if="step === 1 && (mode === 'upload' || createMode === 'storyboard')" class="create-step" aria-label="选择剧本">
      <header class="step-head">
        <h1>{{ mode === 'upload' ? '选择要归入的剧本' : '选择要改编的剧本' }}</h1>
        <p>{{ mode === 'upload' ? '上传的成片会归入这部剧本的视频合集，与其他视频一起管理、审核与发布。' : '视频从剧本的一个分镜生成；同一部剧本的视频会归入同一个合集，合集只做归集，不参与审核与发布。' }}</p>
      </header>
      <div class="step-tools">
        <input v-model="workKeyword" class="step-search" type="search" placeholder="搜索剧本名称或简介" aria-label="搜索剧本" />
        <span class="cost">{{ filteredWorks.length }} 部可选剧本</span>
      </div>
      <LoadState :pending="pending" :error="error" :retry="load" />
      <template v-if="!pending && !error">
        <div v-if="filteredWorks.length" class="pick-grid">
          <button v-for="work in filteredWorks" :key="work.workId" type="button" class="pick-card" @click="pickWork(work)">
            <span class="pick-cover" aria-hidden="true">{{ work.title?.slice(0, 1) }}</span>
            <span class="pick-copy">
              <span class="pick-title">《{{ work.title }}》</span>
              <small class="pick-meta">{{ words(work.wordCount) }} · 更新于 {{ dateText(work.updateTime).slice(5) }}</small>
              <span class="pick-summary">{{ work.summary || '尚未填写简介。' }}</span>
            </span>
          </button>
        </div>
        <LoadState v-else empty :empty-text="works.length ? '没有找到符合当前搜索的剧本。' : '你还没有剧本，先去创作一部剧本再来生成视频。'">
          <button v-if="!works.length" type="button" class="btn sm" @click="router.push('/works/create')">去创作剧本</button>
        </LoadState>
      </template>
    </section>

    <section v-else-if="step === 1 && createMode === 'prompt'" class="create-step" aria-label="写创作提示词">
      <header class="step-head">
        <h1>写提示词</h1>
        <p>不使用剧本、分镜与人物资产，只按这段提示词生成一条独立成片；生成后同样可以提交审核、发布。</p>
      </header>
      <form class="confirm-sheet" novalidate @submit.prevent="submitPrompt">
        <div class="confirm-row confirm-style">
          <span class="confirm-key">风格模板 <small class="field-hint">点选套用，下面的提示词可以继续修改</small></span>
          <div class="style-picks" role="group" aria-label="风格模板">
            <button
              v-for="item in styleTemplates"
              :key="item.id"
              type="button"
              class="style-pick"
              :aria-pressed="styleActive(item)"
              :data-selected="styleActive(item)"
              @click="applyStyleTemplate(item)"
            >
              <b>{{ item.name }}</b>
              <small>{{ item.summary }}</small>
            </button>
          </div>
        </div>
        <label class="confirm-row">
          <span class="confirm-key">创作提示词 <em aria-hidden="true">*</em></span>
          <textarea v-model="form.prompt" rows="6" maxlength="700" required placeholder="例如：雨夜的旧城街口，镜头缓慢推近一位撑伞的女子，霓虹倒映在积水里，色调偏冷。" aria-label="创作提示词" />
          <small class="field-hint">{{ form.prompt.trim().length }}/700</small>
        </label>
        <label class="confirm-row">
          <span class="confirm-key">视频名称</span>
          <input v-model="form.title" maxlength="100" placeholder="留空则使用「AI 创作视频」" aria-label="视频名称" />
        </label>
        <label class="confirm-row">
          <span class="confirm-key">简介</span>
          <textarea v-model="form.summary" rows="3" maxlength="500" placeholder="一句话介绍这条视频。" aria-label="简介" />
        </label>
        <div class="confirm-row">
          <span class="confirm-key">生成模型</span>
          <div v-if="models.length" class="model-picks" role="radiogroup" aria-label="生成模型">
            <button
              v-for="item in models"
              :key="item.modelKey"
              type="button"
              class="model-pick"
              role="radio"
              :aria-checked="selectedModel === item.modelKey"
              :data-selected="selectedModel === item.modelKey"
              @click="selectedModel = item.modelKey"
            >
              <span class="model-head">
                <b>{{ item.displayName }}</b>
                <span v-if="item.isDefault" class="model-chip">默认</span>
              </span>
              <small class="model-key">{{ item.modelKey }}</small>
              <span class="model-meta">
                <span v-if="item.freeQuota">免费额度：{{ item.freeQuota }}</span>
                <span v-if="item.priceNote">计费：{{ item.priceNote }}</span>
                <span>时长：{{ item.durationSeconds ? item.durationSeconds + ' 秒' : '上游默认（多为 5 秒）' }}</span>
              </span>
            </button>
          </div>
          <p v-else class="confirm-note">{{ modelsError || '暂无可选模型，将使用平台默认模型生成。' }}</p>
        </div>
        <p v-if="submitError" class="note bad" role="alert">{{ submitError }}</p>
        <footer class="step-foot">
          <span class="cost">1 条独立成片 · 不关联剧本与分镜{{ selectedModelName ? ` · ${selectedModelName}` : '' }}</span>
          <div class="step-actions">
            <button type="button" class="btn quiet" :disabled="submitting" @click="resetCreateMode">上一步</button>
            <button type="submit" class="btn" :disabled="submitting || !form.prompt.trim() || !canCreate">{{ submitting ? '生成中…' : '生成视频' }}</button>
          </div>
        </footer>
      </form>
    </section>

    <section v-else-if="step === 2 && mode === 'ai'" class="create-step" aria-label="选择分镜">
      <header class="step-head">
        <h1>选择一个分镜</h1>
        <p>每条视频只对应一个分镜，生成后单独提交审核、单独发布；再取其他分镜可以继续生成同合集里的新视频。</p>
      </header>
      <p class="step-linked">关联剧本《{{ selectedWork?.title }}》</p>
      <LoadState :pending="storyboardsPending" :error="storyboardsError" :retry="loadStoryboards" />
      <template v-if="!storyboardsPending && !storyboardsError">
        <div v-if="storyboards.length" class="storyboard-picks">
          <button
            v-for="row in storyboards"
            :key="row.storyboardId"
            type="button"
            class="storyboard-pick"
            :aria-pressed="String(selectedId) === String(row.storyboardId)"
            :data-selected="String(selectedId) === String(row.storyboardId)"
            @click="selectStoryboard(row)"
          >
            <span class="pick-head">
              <b>{{ row.chapterTitle || (row.chapterNo ? `第 ${row.chapterNo} 章` : '未命名分镜') }}</b>
              <span class="pick-tags">{{ words(row.wordCount) }} · {{ storyboardStatus(row.status) }}</span>
            </span>
            <span class="pick-body">{{ preview(row.content) }}</span>
          </button>
        </div>
        <LoadState v-else empty empty-text="这部剧本还没有分镜，先去创作工作台生成分镜再来。">
          <button type="button" class="btn sm" @click="goStoryboard">去写分镜</button>
        </LoadState>
      </template>
      <footer class="step-foot">
        <span class="cost">{{ selected ? `已选「${selected.chapterTitle || '未命名分镜'}」，将生成 1 条视频` : '请选择一个分镜继续。' }}</span>
        <div class="step-actions">
          <button type="button" class="btn quiet" @click="step = 1">上一步</button>
          <button type="button" class="btn" :disabled="!selected" @click="toConfirm">下一步：确认生成</button>
        </div>
      </footer>
    </section>

    <section v-else-if="step === 2 && mode === 'upload'" class="create-step" aria-label="上传成片">
      <header class="step-head">
        <h1>上传成片</h1>
        <p>支持 mp4、mov、m4v、webm、avi，单个文件不超过 500MB；上传后进入这个剧本的视频合集，可直接提交审核。</p>
      </header>
      <p class="step-linked">关联剧本《{{ selectedWork?.title }}》</p>
      <form class="confirm-sheet" novalidate @submit.prevent="submitUpload">
        <div class="confirm-row">
          <span class="confirm-key">视频文件 <em aria-hidden="true">*</em></span>
          <label class="upload-drop" :data-filled="!!uploadFile" @dragover.prevent @drop.prevent="pickUpload">
            <input type="file" accept=".mp4,.mov,.m4v,.webm,.avi" @change="pickUpload" />
            <template v-if="uploadFile">
              <b>{{ uploadFile.name }}</b>
              <small>{{ formatSize(uploadFile.size) }}{{ uploadDuration ? ` · ${uploadDuration} 秒` : '' }}</small>
            </template>
            <template v-else>
              <b>点击选择视频文件</b>
              <small>也可以把文件拖到这里；单个文件 ≤ 500MB</small>
            </template>
          </label>
        </div>
        <label class="confirm-row">
          <span class="confirm-key">关联章节</span>
          <select v-model="selectedChapterId">
            <option :value="null">不关联章节</option>
            <option v-for="chapter in chapters" :key="chapter.chapterId" :value="chapter.chapterId">{{ chapter.chapterTitle || `第 ${chapter.chapterNo} 章` }}</option>
          </select>
          <small v-if="chaptersPending" class="field-hint">章节加载中…</small>
          <small v-else-if="chaptersError" class="field-hint">{{ chaptersError }}</small>
          <small v-else-if="!chapters.length" class="field-hint">这部剧本还没有章节，可以先不关联。</small>
        </label>
        <label class="confirm-row">
          <span class="confirm-key">视频名称</span>
          <input v-model="form.title" maxlength="100" placeholder="留空时使用文件名" aria-label="视频名称" />
        </label>
        <label class="confirm-row">
          <span class="confirm-key">简介</span>
          <textarea v-model="form.summary" rows="4" maxlength="500" placeholder="一句话介绍这条视频。" aria-label="简介" />
        </label>
        <p v-if="submitError" class="note bad" role="alert">{{ submitError }}</p>
        <footer class="step-foot">
          <span class="cost">{{ uploadFile ? `${formatSize(uploadFile.size)} · 直接归入合集` : '请选择视频文件继续。' }}</span>
          <div class="step-actions">
            <button type="button" class="btn quiet" :disabled="submitting" @click="step = 1">上一步</button>
            <button type="submit" class="btn" :disabled="submitting || !uploadFile">{{ submitting ? '上传中…' : '上传成片' }}</button>
          </div>
        </footer>
      </form>
    </section>

    <section v-else class="create-step" aria-label="确认生成">
      <header class="step-head">
        <h1>确认生成</h1>
        <p>生成后进入这个剧本的视频合集；视频生成完成后才能提交审核。</p>
      </header>
      <p class="step-linked">关联剧本《{{ selectedWork?.title }}》 · 分镜「{{ selected?.chapterTitle || '未命名分镜' }}」</p>
      <form class="confirm-sheet" novalidate @submit.prevent="submit">
        <label class="confirm-row">
          <span class="confirm-key">视频名称 <em aria-hidden="true">*</em></span>
          <input v-model="form.title" maxlength="100" required placeholder="默认沿用分镜所属章节标题" aria-label="视频名称" />
        </label>
        <label class="confirm-row">
          <span class="confirm-key">简介</span>
          <textarea v-model="form.summary" rows="4" maxlength="500" placeholder="一句话介绍这条视频。" aria-label="简介" />
        </label>
        <div class="confirm-row confirm-style">
          <span class="confirm-key">风格模板 <small class="field-hint">点选套用，下面的生成提示词可以继续修改</small></span>
          <div class="style-picks" role="group" aria-label="风格模板">
            <button
              v-for="item in styleTemplates"
              :key="item.id"
              type="button"
              class="style-pick"
              :aria-pressed="styleActive(item)"
              :data-selected="styleActive(item)"
              @click="applyStyleTemplate(item)"
            >
              <b>{{ item.name }}</b>
              <small>{{ item.summary }}</small>
            </button>
          </div>
        </div>
        <label class="confirm-row">
          <span class="confirm-key">生成提示词</span>
          <textarea v-model="form.prompt" rows="4" maxlength="700" placeholder="按这一镜的画面、动作、运镜写；留空则用分镜原文自动生成。" aria-label="生成提示词" />
        </label>
        <div class="confirm-row confirm-cast">
          <span class="confirm-key">出镜人物</span>
          <div class="cast-pick">
            <p v-if="charactersPending" class="confirm-note">正在加载作品人物…</p>
            <p v-else-if="!characters.length" class="confirm-note">这部作品还没有人物资产，可先在工作台的「资产信息」里补充。</p>
            <div v-else class="cast-picks" role="group" aria-label="出镜人物">
              <label v-for="character in characters" :key="character.characterId" class="cast-pick-row" :data-checked="form.characterIds.includes(character.characterId)">
                <input v-model="form.characterIds" type="checkbox" :value="character.characterId" :disabled="submitting" />
                <span class="cast-avatar" aria-hidden="true">
                  <img v-if="characterAvatar(character)" :src="characterAvatar(character)" :alt="character.name" loading="lazy" @error="dropAvatar(character)" />
                  <template v-else>{{ (character.name || '?').slice(0, 1) }}</template>
                </span>
                <span class="cast-copy">
                  <span class="cast-name">{{ character.name }}</span>
                  <small>{{ character.alias || roleLabel(character.roleType) }}</small>
                </span>
              </label>
            </div>
            <button v-if="characters.length" type="button" class="btn sm ghost cast-pick-all" :disabled="submitting" @click="toggleAllCast">{{ form.characterIds.length === characters.length ? '取消全选' : '全选' }}</button>
          </div>
        </div>
        <div class="confirm-row">
          <span class="confirm-key">生成模型</span>
          <div v-if="models.length" class="model-picks" role="radiogroup" aria-label="生成模型">
            <button
              v-for="item in models"
              :key="item.modelKey"
              type="button"
              class="model-pick"
              role="radio"
              :aria-checked="selectedModel === item.modelKey"
              :data-selected="selectedModel === item.modelKey"
              @click="selectedModel = item.modelKey"
            >
              <span class="model-head">
                <b>{{ item.displayName }}</b>
                <span v-if="item.isDefault" class="model-chip">默认</span>
              </span>
              <small class="model-key">{{ item.modelKey }}</small>
              <span class="model-meta">
                <span v-if="item.freeQuota">免费额度：{{ item.freeQuota }}</span>
                <span v-if="item.priceNote">计费：{{ item.priceNote }}</span>
                <span>时长：{{ item.durationSeconds ? item.durationSeconds + ' 秒' : '上游默认（多为 5 秒）' }}</span>
              </span>
            </button>
          </div>
          <p v-else class="confirm-note">{{ modelsError || '暂无可选模型，将使用平台默认模型生成。' }}</p>
        </div>
        <div class="confirm-row">
          <span class="confirm-key">来源分镜</span>
          <p class="confirm-note">{{ words(selected?.wordCount) }} · {{ storyboardStatus(selected?.status) }} · {{ preview(selected?.content).slice(0, 80) }}{{ preview(selected?.content).length > 80 ? '…' : '' }}</p>
        </div>
        <p v-if="submitError" class="note bad" role="alert">{{ submitError }}</p>
        <footer class="step-foot">
          <span class="cost">1 条视频 · 由所选分镜生成{{ selectedModelName ? ` · ${selectedModelName}` : '' }}</span>
          <div class="step-actions">
            <button type="button" class="btn quiet" :disabled="submitting" @click="step = 2">上一步</button>
            <button type="submit" class="btn" :disabled="submitting || !canCreate">{{ submitting ? '生成中…' : '生成视频' }}</button>
          </div>
        </footer>
      </form>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { usePortal } from '../../../utils/portal.js'
import { friendlyErrorMessage } from '../../../utils/friendly-error.js'
import { dateText, words } from '../../../utils/creator.js'
import { documentText } from '../../../utils/document.js'
import { videoStyleTemplates as builtinVideoStyleTemplates } from '../../../utils/video.js'
import { avatarUrl } from '../../../utils/avatarUrl.js'
import LoadState from '../../../components/LoadState.vue'

const { api, canCreate, handleError } = usePortal()
const route = useRoute()
const router = useRouter()
const mode = ref(route.query.mode === 'upload' ? 'upload' : 'ai')
// AI 创作的两种方式：storyboard 沿用现有分镜，prompt 只写提示词自由创作。
const createMode = ref('')
const steps = computed(() => {
  if (mode.value === 'upload') {
    return [
      { key: 'script', label: '选择剧本', note: '归入剧本合集' },
      { key: 'upload', label: '上传成片', note: '本地视频文件' }
    ]
  }
  if (!createMode.value) return []
  if (createMode.value === 'prompt') {
    return [{ key: 'prompt', label: '写提示词', note: '不占用剧本与分镜' }]
  }
  return [
    { key: 'script', label: '选择剧本', note: '从已有剧本出发' },
    { key: 'storyboard', label: '选择分镜', note: '一个分镜一条视频' },
    { key: 'confirm', label: '确认生成', note: '归入作品合集' }
  ]
})
const createBarNote = computed(() => {
  if (mode.value === 'upload') return '上传自己的成片，归入剧本合集'
  if (createMode.value === 'prompt') return '自由创作：只用提示词，不关联剧本与分镜'
  if (createMode.value === 'storyboard') return '一个分镜生成一条视频'
  return '选择创作方式：现有分镜，或只写提示词'
})
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024
const works = ref([])
const pending = ref(true)
const error = ref('')
const workKeyword = ref('')
const workId = ref(null)
const selectedWork = ref(null)
const storyboards = ref([])
const storyboardsPending = ref(false)
const storyboardsError = ref('')
const selectedId = ref(null)
const chapters = ref([])
const chaptersPending = ref(false)
const chaptersError = ref('')
const selectedChapterId = ref(null)
const step = ref(1)
const form = reactive({ title: '', summary: '', prompt: '', characterIds: [] })
const characters = ref([])
const charactersPending = ref(false)
const roleLabels = { lead: '主角', supporting: '配角', guest: '客串' }
const roleLabel = role => roleLabels[role] || '角色'
const avatarFailed = reactive({})
const characterAvatar = character => (avatarFailed[character.characterId] ? '' : avatarUrl(character.avatarUrl))
function dropAvatar(character) { avatarFailed[character.characterId] = true }
const styleTemplates = ref(builtinVideoStyleTemplates.map(item => ({ ...item })))
async function loadStyleTemplates() {
  try {
    const rows = (await api.value.listVideoStyleTemplates())
      .map(row => ({ id: String(row.templateId ?? row.templateName), name: row.templateName, summary: row.summary || '', prompt: row.prompt || '' }))
      .filter(row => row.name && row.prompt)
    if (rows.length) styleTemplates.value = rows
  } catch { /* 接口不可用时保留内置模板 */ }
}
const styleActive = item => form.prompt.includes(item.prompt)
function applyStyleTemplate(item) {
  const current = form.prompt.trim()
  const onlyStyle = !current || styleTemplates.value.some(row => row.prompt === current)
  if (onlyStyle) form.prompt = item.prompt
  else if (!current.includes(item.prompt)) form.prompt = `${item.prompt}\n${current}`.slice(0, 700)
}
function toggleAllCast() {
  form.characterIds = form.characterIds.length === characters.value.length ? [] : characters.value.map(item => item.characterId)
}
async function loadCharacters() {
  if (!workId.value) return
  charactersPending.value = true
  try {
    const rows = await api.value.listWorkCharacters(workId.value)
    characters.value = (Array.isArray(rows) ? rows : []).filter(item => item && item.characterId)
  } catch {
    characters.value = []
  } finally {
    charactersPending.value = false
  }
}
const models = ref([])
const modelsError = ref('')
const selectedModel = ref('')
const selectedModelName = computed(() => models.value.find(item => item.modelKey === selectedModel.value)?.displayName || '')
const submitting = ref(false)
const submitError = ref('')
const uploadFile = ref(null)
const uploadDuration = ref(0)
const filteredWorks = computed(() => {
  const query = workKeyword.value.trim()
  if (!query) return works.value
  return works.value.filter(work => (work.title || '').includes(query) || (work.summary || '').includes(query))
})
const selected = computed(() => storyboards.value.find(row => String(row.storyboardId) === String(selectedId.value)) || null)
const stepState = index => (index < step.value ? 'done' : index === step.value ? 'active' : '')
const statusLabels = { ai_reviewing: 'AI审核中', pending: '待人工审核', approved: '审核通过', rejected: '审核驳回' }
const storyboardStatus = status => statusLabels[status] || '待审核'
const preview = content => documentText(content).replace(/\s+/g, ' ').trim()
function goList() { router.push('/works?module=videos') }
function goStoryboard() { router.push({ path: `/works/${workId.value}/studio`, query: { view: 'chapter', tab: 'storyboard' } }) }
function pickWork(work) {
  workId.value = work.workId
  selectedWork.value = work
  selectedId.value = null
  selectedChapterId.value = null
  chapters.value = []
  form.title = ''
  form.summary = ''
  form.prompt = ''
  form.characterIds = []
  characters.value = []
  submitError.value = ''
  step.value = 2
  loadCharacters()
  if (mode.value === 'ai') loadStoryboards()
  else loadChapters()
}
function formatSize(bytes) {
  if (!bytes) return '0 B'
  if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB'
  return Math.max(1, Math.round(bytes / 1024)) + ' KB'
}
function pickUpload(event) {
  const file = event?.target?.files?.[0] || event?.dataTransfer?.files?.[0] || null
  if (event?.target?.value) event.target.value = ''
  if (!file) return
  if (!/\.(mp4|mov|m4v|webm|avi)$/i.test(file.name)) {
    submitError.value = '只支持 mp4、mov、m4v、webm、avi 格式的视频。'
    uploadFile.value = null
    uploadDuration.value = 0
    return
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    submitError.value = '视频文件不能超过 500MB。'
    uploadFile.value = null
    uploadDuration.value = 0
    return
  }
  uploadFile.value = file
  uploadDuration.value = 0
  submitError.value = ''
  if (!form.title.trim()) form.title = file.name.replace(/\.[^.]+$/, '').slice(0, 100)
  const probe = document.createElement('video')
  probe.preload = 'metadata'
  probe.onloadedmetadata = () => {
    if (Number.isFinite(probe.duration) && probe.duration > 0) uploadDuration.value = Math.round(probe.duration)
    URL.revokeObjectURL(probe.src)
  }
  probe.src = URL.createObjectURL(file)
}
function selectStoryboard(row) { selectedId.value = row.storyboardId }
function chooseMode(kind) {
  createMode.value = kind
  step.value = 1
  submitError.value = ''
  form.title = ''
  form.summary = ''
  form.prompt = ''
}
function resetCreateMode() {
  createMode.value = ''
  step.value = 1
  workId.value = null
  selectedWork.value = null
  selectedId.value = null
  storyboards.value = []
  form.title = ''
  form.summary = ''
  form.prompt = ''
  form.characterIds = []
  submitError.value = ''
}
async function load() {
  pending.value = true; error.value = ''
  try { works.value = await api.value.listWorks() }
  catch (failure) { error.value = failure.message || '剧本加载失败'; await handleError(failure) }
  finally { pending.value = false }
}
async function loadStoryboards() {
  if (!workId.value) return
  storyboardsPending.value = true; storyboardsError.value = ''
  try {
    const result = await api.value.listWorkStoryboards(workId.value)
    const rows = Array.isArray(result) ? result : result?.list || result?.rows || []
    storyboards.value = rows.filter(row => row.storyboardId)
  } catch (failure) { storyboardsError.value = failure.message || '分镜加载失败'; await handleError(failure) }
  finally { storyboardsPending.value = false }
}
async function loadChapters() {
  if (!workId.value) return
  chaptersPending.value = true; chaptersError.value = ''
  try {
    const detail = await api.value.getWork(workId.value)
    chapters.value = Array.isArray(detail?.chapters) ? detail.chapters.filter(chapter => chapter.chapterId) : []
  } catch (failure) {
    chapters.value = []
    chaptersError.value = failure.message || '章节加载失败'
    await handleError(failure)
  } finally { chaptersPending.value = false }
}
function toConfirm() {
  if (!selected.value) return
  if (!form.title.trim()) form.title = selected.value.chapterTitle || '分镜视频'
  step.value = 3
}
async function loadModels() {
  try {
    const rows = await api.value.listVideoModels()
    models.value = (Array.isArray(rows) ? rows : []).filter(item => item && item.modelKey)
    const preferred = models.value.find(item => item.isDefault) || models.value[0]
    if (preferred) selectedModel.value = preferred.modelKey
  } catch {
    modelsError.value = '模型列表加载失败，将使用平台默认模型生成。'
  }
}
async function submit() {
  const title = form.title.trim()
  if (!title) { submitError.value = '请填写视频名称。'; return }
  if (!selectedId.value) { submitError.value = '请先选择分镜。'; return }
  submitting.value = true; submitError.value = ''
  try {
    const created = await api.value.createVideo({
      storyboardId: selectedId.value,
      title,
      summary: form.summary.trim(),
      prompt: form.prompt.trim() || undefined,
      characterIds: form.characterIds.length ? form.characterIds : undefined,
      model: selectedModel.value || undefined
    })
    router.replace('/works/videos/' + created.video.videoId)
  } catch (failure) {
    submitError.value = friendlyErrorMessage({ status: failure.status, code: failure.code, message: failure.message, fallback: '视频生成失败，请稍后重试。' })
    await handleError(failure)
  } finally { submitting.value = false }
}
async function submitPrompt() {
  const prompt = form.prompt.trim()
  if (!prompt) { submitError.value = '请填写创作提示词。'; return }
  submitting.value = true; submitError.value = ''
  try {
    const created = await api.value.createVideoFromPrompt({
      title: form.title.trim() || undefined,
      summary: form.summary.trim() || undefined,
      prompt,
      model: selectedModel.value || undefined
    })
    router.replace('/works/videos/' + created.video.videoId)
  } catch (failure) {
    submitError.value = friendlyErrorMessage({ status: failure.status, code: failure.code, message: failure.message, fallback: '视频生成失败，请稍后重试。' })
    await handleError(failure)
  } finally { submitting.value = false }
}
async function submitUpload() {
  if (!uploadFile.value) { submitError.value = '请选择要上传的视频文件。'; return }
  if (!workId.value) { submitError.value = '请先选择要归入的剧本。'; return }
  submitting.value = true; submitError.value = ''
  try {
    const created = await api.value.uploadVideo({
      file: uploadFile.value,
      workId: workId.value,
      chapterId: selectedChapterId.value || undefined,
      title: form.title.trim() || undefined,
      summary: form.summary.trim() || undefined,
      durationSeconds: uploadDuration.value || undefined
    })
    router.replace('/works/videos/' + created.video.videoId)
  } catch (failure) {
    const fallback = failure.status === 413 ? '视频文件过大，单个文件不能超过 500MB。' : '视频上传失败，请稍后重试。'
    submitError.value = friendlyErrorMessage({ status: failure.status, code: failure.code, message: failure.message, fallback })
    await handleError(failure)
  } finally { submitting.value = false }
}
async function resumeFromQuery() {
  const queryWorkId = Number(route.query.workId)
  if (!Number.isSafeInteger(queryWorkId) || queryWorkId <= 0) return
  workId.value = queryWorkId
  selectedWork.value = works.value.find(work => work.workId === queryWorkId) || null
  if (mode.value === 'ai') createMode.value = 'storyboard'
  step.value = 2
  if (!selectedWork.value) {
    try { selectedWork.value = (await api.value.getWork(queryWorkId))?.work || null } catch { /* 无权限时由分镜加载给出提示 */ }
  }
  await (mode.value === 'ai' ? loadStoryboards() : loadChapters())
}
onMounted(async () => { loadStyleTemplates(); await load(); loadModels(); await resumeFromQuery() })
</script>

<style scoped>
.create-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.video-steps { display: grid; grid-template-columns: repeat(var(--step-count, 3), minmax(0, 1fr)); margin: 18px 0 0; padding: 0; list-style: none; border: 1px solid var(--rule); border-radius: var(--radius); overflow: hidden; }
.video-steps li { display: flex; align-items: center; gap: 10px; padding: 14px 18px; border-right: 1px solid var(--rule); background: var(--paper-2); }
.video-steps li:last-child { border-right: 0; }
.video-steps li[data-state="active"] { background: #fff; }
.video-steps li[data-state="active"] .step-no { background: var(--cinnabar); color: #fff; border-color: var(--cinnabar); }
.video-steps li[data-state="done"] .step-no { background: var(--bamboo-w); color: var(--bamboo); border-color: transparent; }
.step-no { display: grid; place-items: center; width: 26px; height: 26px; flex: none; border: 1px solid var(--rule); border-radius: 50%; font-size: 12px; color: var(--ink-3); }
.step-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.step-copy b { font-size: 14px; }
.step-copy small { font-size: 12px; color: var(--ink-3); }
.create-step { display: flex; flex-direction: column; gap: 16px; padding-top: 26px; }
.mode-picks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; max-width: 880px; }
.mode-pick { display: flex; flex-direction: column; gap: 8px; padding: 20px; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--paper-2); text-align: left; }
.mode-pick:hover { border-color: #9ab1c1; box-shadow: 0 6px 16px rgb(31 58 81 / 8%); }
.mode-pick:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.mode-pick b { font-family: var(--serif); font-size: 18px; }
.mode-pick small { color: var(--ink-2); font-size: 13px; line-height: 1.6; }
.mode-tag { align-self: flex-start; padding: 1px 8px; border-radius: 999px; background: var(--bamboo-w); color: var(--bamboo); font-size: 11.5px; }
.step-head h1 { margin: 0; font-family: var(--serif); font-size: 26px; font-weight: 600; letter-spacing: .04em; }
.step-head p { margin: 6px 0 0; color: var(--ink-2); font-size: 13px; }
.step-tools { display: flex; align-items: center; gap: 14px; }
.step-search { width: min(340px, 100%); height: 34px; padding: 0 10px; }
.step-tools .cost { margin-left: auto; }
.upload-drop { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 30px 18px; border: 1px dashed var(--rule); border-radius: 10px; background: var(--paper-2); text-align: center; cursor: pointer; }
.upload-drop:hover { border-color: var(--indigo); background: var(--indigo-wash); }
.upload-drop[data-filled="true"] { border-style: solid; border-color: var(--bamboo); background: var(--bamboo-w); }
.upload-drop input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.upload-drop b { font-size: 14px; word-break: break-all; }
.upload-drop small { font-size: 12px; color: var(--ink-3); }
.step-linked { margin: 0; color: var(--ink-3); font-size: 12px; }
.pick-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.pick-card { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 12px; padding: 10px; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--paper-2); text-align: left; }
.pick-card:hover { border-color: #9ab1c1; box-shadow: 0 6px 16px rgb(31 58 81 / 8%); }
.pick-card:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.pick-cover { display: grid; place-items: center; aspect-ratio: 3 / 4; border-radius: 6px; background: linear-gradient(160deg, #24313d, #101820); color: rgb(255 255 255 / .5); font-family: var(--serif); font-size: 32px; }
.pick-copy { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.pick-title { font-family: var(--serif); font-size: 16px; }
.pick-meta { font-size: 12px; color: var(--ink-3); }
.pick-summary { display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; font-size: 13px; line-height: 1.5; color: var(--ink-2); }
.storyboard-picks { display: flex; flex-direction: column; gap: 10px; }
.storyboard-pick { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border: 1px solid var(--rule); border-radius: 10px; background: var(--paper-2); text-align: left; }
.storyboard-pick:hover { border-color: #9ab1c1; }
.storyboard-pick:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.storyboard-pick[data-selected="true"] { border-color: var(--indigo); background: var(--indigo-wash); box-shadow: inset 3px 0 0 var(--indigo); }
.pick-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.pick-head b { font-family: var(--serif); font-size: 15px; }
.pick-tags { flex: none; font-size: 12px; color: var(--ink-3); }
.pick-body { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 13px; line-height: 1.6; color: var(--ink-2); }
.step-foot { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding-top: 6px; }
.step-actions { display: flex; gap: 10px; flex: none; }
.confirm-sheet { display: flex; flex-direction: column; gap: 16px; max-width: 720px; padding: 20px; border: 1px solid var(--rule); border-radius: var(--radius); background: #fff; }
.confirm-row { display: grid; gap: 6px; }
.confirm-key { font-size: 12.5px; color: var(--ink-2); }
.confirm-key em { color: var(--cinnabar); font-style: normal; }
.confirm-row input:not([type='checkbox']):not([type='radio']), .confirm-row select, .confirm-row textarea { width: 100%; padding: 8px 10px; border: 1px solid var(--rule); border-radius: 6px; background: #fff; font: inherit; font-size: 14px; }
.confirm-row select { height: 36px; padding-block: 0; }
.confirm-row input:not([type='checkbox']):not([type='radio']):focus-visible, .confirm-row select:focus-visible, .confirm-row textarea:focus-visible { outline: 2px solid var(--indigo-dim); outline-offset: 1px; }
.field-hint { font-size: 12px; color: var(--ink-3); }
.confirm-note { margin: 0; padding: 8px 10px; border: 1px dashed var(--rule); border-radius: 6px; color: var(--ink-3); font-size: 13px; }
.model-picks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.model-pick { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--rule); border-radius: 10px; background: var(--paper-2); text-align: left; }
.model-pick:hover { border-color: #9ab1c1; }
.model-pick:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.model-pick[data-selected="true"] { border-color: var(--indigo); background: var(--indigo-wash); box-shadow: inset 3px 0 0 var(--indigo); }
.model-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.model-head b { font-family: var(--serif); font-size: 15px; }
.model-chip { flex: none; padding: 1px 6px; border-radius: 999px; background: var(--bamboo-w); color: var(--bamboo); font-size: 11px; }
.model-key { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; color: var(--ink-3); }
.model-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: var(--ink-2); }
@media (max-width: 720px) {
  .model-picks { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 1180px) {
  .pick-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .video-steps { grid-template-columns: minmax(0, 1fr); }
  .video-steps li { border-right: 0; border-bottom: 1px solid var(--rule); }
  .video-steps li:last-child { border-bottom: 0; }
  .pick-grid { grid-template-columns: minmax(0, 1fr); }
  .mode-picks { grid-template-columns: minmax(0, 1fr); }
  .step-foot { flex-direction: column; align-items: flex-start; }
}

/* 确认页：生成提示词与出镜人物 */
.confirm-style .style-picks { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: 8px; }
.style-pick { display: flex; flex-direction: column; gap: 3px; padding: 9px 11px; border: 1px solid var(--rule); border-radius: 9px; background: var(--paper-2); text-align: left; }
.style-pick:hover { border-color: #9ab1c1; }
.style-pick:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.style-pick[data-selected="true"] { border-color: var(--indigo); background: var(--indigo-wash); box-shadow: inset 3px 0 0 var(--indigo); }
.style-pick b { font-family: var(--serif); font-size: 14px; }
.style-pick small { color: var(--ink-3); font-size: 11.5px; line-height: 1.5; }
.confirm-cast .cast-pick { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.cast-picks { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px; }
.cast-pick-row { display: flex; align-items: center; gap: 8px; padding: 7px 10px; border: 1px solid var(--rule); border-radius: 8px; background: #fff; font-size: 13px; cursor: pointer; }
.cast-pick-row:hover { border-color: var(--rule-2); }
.cast-pick-row[data-checked="true"] { border-color: var(--indigo); background: var(--indigo-wash); }
.cast-pick-row input { flex: none; }
.cast-avatar { display: grid; place-items: center; width: 36px; height: 36px; flex: none; overflow: hidden; border-radius: 50%; background: #e9eef1; color: var(--ink-2); font-family: var(--serif); font-size: 14px; }
.cast-avatar img { display: block; width: 100%; height: 100%; object-fit: cover; }
.cast-copy { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.cast-name { color: var(--ink); }
.cast-copy small { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink-3); font-size: 11.5px; }
.cast-pick-all { align-self: flex-start; }
</style>
