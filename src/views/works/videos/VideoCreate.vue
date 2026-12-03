<template>
  <div class="work-page video-create-page">
    <header class="create-bar">
      <button type="button" class="btn quiet sm" @click="goList">← 返回视频合集</button>
      <span class="cost">一个分镜生成一条视频</span>
    </header>

    <ol class="video-steps" aria-label="生成步骤">
      <li v-for="(item, index) in steps" :key="item.key" :data-state="stepState(index + 1)" :aria-current="step === index + 1 ? 'step' : null">
        <span class="step-no" aria-hidden="true">{{ step > index + 1 ? '✓' : index + 1 }}</span>
        <span class="step-copy"><b>{{ item.label }}</b><small>{{ item.note }}</small></span>
      </li>
    </ol>

    <section v-if="step === 1" class="create-step" aria-label="选择剧本">
      <header class="step-head">
        <h1>选择要改编的剧本</h1>
        <p>视频从剧本的一个分镜生成；同一部剧本的视频会归入同一个合集，合集只做归集，不参与审核与发布。</p>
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

    <section v-else-if="step === 2" class="create-step" aria-label="选择分镜">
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
        <div class="confirm-row">
          <span class="confirm-key">来源分镜</span>
          <p class="confirm-note">{{ words(selected?.wordCount) }} · {{ storyboardStatus(selected?.status) }} · {{ preview(selected?.content).slice(0, 80) }}{{ preview(selected?.content).length > 80 ? '…' : '' }}</p>
        </div>
        <p v-if="submitError" class="note bad" role="alert">{{ submitError }}</p>
        <footer class="step-foot">
          <span class="cost">1 条视频 · 由所选分镜生成</span>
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
import LoadState from '../../../components/LoadState.vue'

const { api, canCreate, handleError } = usePortal()
const route = useRoute()
const router = useRouter()
const steps = [
  { key: 'script', label: '选择剧本', note: '从已有剧本出发' },
  { key: 'storyboard', label: '选择分镜', note: '一个分镜一条视频' },
  { key: 'confirm', label: '确认生成', note: '归入作品合集' }
]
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
const step = ref(1)
const form = reactive({ title: '', summary: '' })
const submitting = ref(false)
const submitError = ref('')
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
  form.title = ''
  form.summary = ''
  submitError.value = ''
  step.value = 2
  loadStoryboards()
}
function selectStoryboard(row) { selectedId.value = row.storyboardId }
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
function toConfirm() {
  if (!selected.value) return
  if (!form.title.trim()) form.title = selected.value.chapterTitle || '分镜视频'
  step.value = 3
}
async function submit() {
  const title = form.title.trim()
  if (!title) { submitError.value = '请填写视频名称。'; return }
  if (!selectedId.value) { submitError.value = '请先选择分镜。'; return }
  submitting.value = true; submitError.value = ''
  try {
    const created = await api.value.createVideo({ storyboardId: selectedId.value, title, summary: form.summary.trim() })
    router.replace('/works/videos/' + created.video.videoId)
  } catch (failure) {
    submitError.value = friendlyErrorMessage({ status: failure.status, code: failure.code, message: failure.message, fallback: '视频生成失败，请稍后重试。' })
    await handleError(failure)
  } finally { submitting.value = false }
}
async function resumeFromQuery() {
  const queryWorkId = Number(route.query.workId)
  if (!Number.isSafeInteger(queryWorkId) || queryWorkId <= 0) return
  workId.value = queryWorkId
  selectedWork.value = works.value.find(work => work.workId === queryWorkId) || null
  step.value = 2
  if (!selectedWork.value) {
    try { selectedWork.value = (await api.value.getWork(queryWorkId))?.work || null } catch { /* 无权限时由分镜加载给出提示 */ }
  }
  await loadStoryboards()
}
onMounted(async () => { await load(); await resumeFromQuery() })
</script>

<style scoped>
.create-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.video-steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: 18px 0 0; padding: 0; list-style: none; border: 1px solid var(--rule); border-radius: var(--radius); overflow: hidden; }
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
.step-head h1 { margin: 0; font-family: var(--serif); font-size: 26px; font-weight: 600; letter-spacing: .04em; }
.step-head p { margin: 6px 0 0; color: var(--ink-2); font-size: 13px; }
.step-tools { display: flex; align-items: center; gap: 14px; }
.step-search { width: min(340px, 100%); height: 34px; padding: 0 10px; }
.step-tools .cost { margin-left: auto; }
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
.confirm-row input, .confirm-row textarea { width: 100%; padding: 8px 10px; border: 1px solid var(--rule); border-radius: 6px; background: #fff; font: inherit; font-size: 14px; }
.confirm-row input:focus-visible, .confirm-row textarea:focus-visible { outline: 2px solid var(--indigo-dim); outline-offset: 1px; }
.confirm-note { margin: 0; padding: 8px 10px; border: 1px dashed var(--rule); border-radius: 6px; color: var(--ink-3); font-size: 13px; }
@media (max-width: 1180px) {
  .pick-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .video-steps { grid-template-columns: minmax(0, 1fr); }
  .video-steps li { border-right: 0; border-bottom: 1px solid var(--rule); }
  .video-steps li:last-child { border-bottom: 0; }
  .pick-grid { grid-template-columns: minmax(0, 1fr); }
  .step-foot { flex-direction: column; align-items: flex-start; }
}
</style>
