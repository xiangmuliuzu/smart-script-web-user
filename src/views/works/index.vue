<template>
  <div class="workspace-layout">
    <section class="workspace-main" :aria-label="section === 'works' ? '我的作品' : '版权与收益'">
      <div class="sec-head sec-head-lg work-shelf-head">
        <div>
          <div class="workspace-switch"><h2><button type="button" :aria-pressed="section === 'works'" @click="section = 'works'">我的作品</button></h2><h2><button type="button" :aria-pressed="section === 'rights'" @click="section = 'rights'">版权与收益</button></h2></div>
          <span v-if="section === 'works'" class="count" aria-live="polite">{{ summary }}</span>
        </div>
        <button v-if="section === 'works'" ref="filterButton" type="button" class="more" :aria-expanded="filterOpen" aria-controls="work-shelf-filters" @click="filterOpen = !filterOpen">筛选 / 搜索</button>
        <form v-show="section === 'works' && filterOpen" id="work-shelf-filters" class="filters" @submit.prevent @keydown.esc.stop.prevent="closeFilters">
          <label class="field">搜索作品<input v-model="keyword" placeholder="输入书名或简介" type="search" aria-label="搜索作品" /></label>
          <label class="field">作品状态<select v-model="status" aria-label="作品状态"><option value="">全部状态</option><option value="generating">生成中</option><option value="draft">草稿</option><option value="failed">生成失败</option><option value="reviewing">审核中</option><option value="revision">待修改</option><option value="published">审核通过</option></select></label>
          <label class="field">最近编辑时间<select id="work-edit-period" v-model="recency"><option v-for="option in workRecencyOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
          <button type="button" class="btn quiet sm" @click="keyword = ''; status = ''; recency = defaultWorkRecency">重置</button>
        </form>
      </div>
      <template v-if="section === 'works'">
      <div v-if="!canCreate" class="note info capability-note">创作者能力尚未开通，开通后即可上传作品与使用 AI 创作。<button class="text-button" @click="openPanel('account', 'profile')">查看个人资料 →</button></div>
      <LoadState :pending="pending" :error="error" :retry="load" />
      <WorkPager v-if="!pending && !error" v-model:page="page" :page-count="pageCount">
        <div class="worklist">
        <button v-if="page === 1" class="workitem new-work" :disabled="!canCreate" @click="startCreate = true"><span class="work-cover"><span class="plus" aria-hidden="true">＋</span></span><span class="work-copy"><span class="work-title"><h3>创作与上传</h3><span class="work-kind">新建作品</span></span><span class="work-synopsis">AI 起稿会先确认作品资料，再进入工作台逐章创作；也可以导入已完成的剧本，或从空白作品开始。</span><span class="work-foot"><span class="work-meta">AI 起稿 / 导入剧本 / 自己编辑</span><span class="btn sm">开始创作</span></span></span></button>
        <button v-for="work in pageWorks" :key="work.workId" class="workitem" :data-reviewing="work.status === 'reviewing'" @click="openWorkCard(work)">
          <span class="work-cover" :class="{ 'script-cover': !hasCover(work) }">
            <img v-if="hasCover(work)" :src="avatarUrl(work.cover)" alt="" @error="failedCovers[work.workId] = work.cover" />
            <template v-else><span class="script-slip">{{ work.title }}</span><span class="bg-glyph" aria-hidden="true">{{ work.title?.slice(0, 1) }}</span></template>
            <span v-if="work.status === 'generating'" class="cover-spinner" role="img" aria-label="生成中"></span>
            <span v-else class="stamp" :data-s="work.status === 'published' && work.shelfStatus === 'on_shelf' ? 'passed' : cardState(work).stamp">{{ work.status === 'published' && work.shelfStatus === 'on_shelf' ? '已上架' : cardState(work).label }}</span>
          </span>
          <span class="work-copy"><span class="work-title"><h3>{{ work.title }}</h3><span class="work-kind">{{ work.blueprintSessionId ? 'AI 起稿' : workType(work.workType) }} · {{ work.genreName || '未分类' }}</span></span><span class="work-synopsis">{{ work.summary || (work.blueprintSessionId ? cardState(work).label : '故事还在酝酿中，继续写下你的下一章。') }}</span><span class="work-foot"><span class="work-meta">{{ work.episodeCount != null ? work.episodeCount + ' 章 · ' : '' }}{{ work.blueprintSessionId ? '' : words(work.wordCount) + ' · ' }}更新于 {{ dateText(workEditedAt(work)).slice(5) }}</span><span class="btn sm" :class="{ quiet: !['revision', 'rejected', 'failed'].includes(work.status) }">{{ cardState(work).action }}</span></span></span>
        </button>
        <LoadState v-if="!filtered.length" class="grid-empty" empty :empty-text="shelfWorks.length ? '没有找到符合当前筛选的作品' : '你的故事，从第一部作品开始。'">
          <button v-if="shelfWorks.length && recency" class="btn sm quiet" type="button" @click="recency = 0">查看全部时间</button>
        </LoadState>
        </div>
      </WorkPager>
      </template>
      <RightsPanel v-else embedded :works="works" />
    </section>
    <aside class="desk-workspace" aria-label="工作台">
      <div class="aside-head"><h2>工作台</h2><span class="aside-note">{{ orderPending || orderError ? '订单待办' : todos.length + ' 项待办' }}</span></div>
      <div class="aside-block"><h3>待办<span v-if="!orderPending && !orderError" class="count">{{ todos.length }}</span></h3>
        <LoadState :pending="orderPending" :error="orderError" :retry="loadTodo" loading-text="正在加载订单…" />
        <div v-if="!orderError && todos.length" class="todo-list" role="region" aria-label="订单待办列表" tabindex="0"><button v-for="order in todos" :key="order.orderId" class="todo-item order-todo" :data-tone="orderTone(order.status)" @click="openPanel('cooperation', 'order', order.orderNo || order.workTitle || '')"><span class="todo-order-head"><b>《{{ order.workTitle || '订单#' + order.orderId }}》</b><em>{{ orderStatusLabel(order.status) }}</em></span><span>订单号：{{ order.orderNo || '#' + order.orderId }} · {{ money(Number(order.amount || 0) / 100) }}</span><span class="todo-progress"><span v-for="(step, i) in orderSteps" :key="step" :class="stepClass(order, i)">{{ step }}</span></span></button></div>
        <p v-if="!orderPending && !orderError && !todos.length" class="cost">暂无待处理订单。</p>
      </div>
      <details class="aside-block activity-list"><summary><h3>最近动态</h3></summary><ul class="aside-log"><li v-for="work in recent" :key="work.workId"><time>{{ dateText(workEditedAt(work)) }}</time>{{ work.title }} · {{ stateOf(work.status).label }}</li></ul><p v-if="!pending && !recent.length" class="cost">暂无最近动态</p></details>
    </aside>
    <StartCreateDialog ref="startDialog" v-model="startCreate" />
  </div>
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isAuthFailure } from '../../auth.js'
import { usePortal } from '../../utils/portal.js'
import { avatarUrl } from '../../utils/avatarUrl.js'
import { stateOf, words, dateText, money, sortWorksDesc, workEditedAt } from '../../utils/creator.js'
import { defaultWorkRecency, workRecencyFilter, workRecencyOptions } from '../../utils/workRecency.js'
import { loadTodoOrders, orderStatusLabel, orderSteps, orderStepIndex } from '../../utils/orderTodo.js'
import LoadState from '../../components/LoadState.vue'
import WorkPager from '../../components/WorkPager.vue'
import { useWorkPageSize } from '../../utils/workPageSize.js'
import RightsPanel from '../panels/Rights.vue'
import StartCreateDialog from './StartCreateDialog.vue'
const { api, canCreate, goWork, openPanel, handleError } = usePortal()
const route = useRoute()
const router = useRouter()
const section = ref('works')
const works = ref([])
const blueprintJobs = ref([])
const failedCovers = ref({})
const pending = ref(true)
const error = ref('')
const filterOpen = ref(false)
const filterButton = ref(null)
function closeFilters() {
  filterOpen.value = false
  filterButton.value?.focus()
}
const startCreate = ref(false)
const startDialog = ref(null)
// 旧编辑页 /works/create?entry=import 重定向后会带 ?start=import：自动打开导入表单并清掉 query。
function consumeStart() {
  const requested = String(route.query.start || '')
  if (!requested) return
  startCreate.value = true
  startDialog.value?.startAt(requested)
  const query = { ...route.query }
  delete query.start
  router.replace({ path: route.path, query }).catch(() => {})
}
const keyword = ref('')
const status = ref('')
const recency = ref(defaultWorkRecency)
const periodLabel = computed(() => workRecencyOptions.find(option => option.value === recency.value)?.label)
const pageSize = useWorkPageSize()
const page = ref(1)
const workType = value => ({ short_drama: '短剧', novel: '小说', script: '剧本' })[value] || '短剧'
const hasCover = work => Boolean(avatarUrl(work.cover) && failedCovers.value[work.workId] !== work.cover)
const blueprintStates = {
  generating: { label: '作品资料生成中', action: '查看进度' },
  draft: { label: '待确认', stamp: 'draft', action: '确认资料' },
  failed: { label: '生成失败', stamp: 'revise', action: '查看并重试' }
}
const cardState = work => work.blueprintSessionId ? blueprintStates[work.status] : stateOf(work.status)
const shelfWorks = computed(() => [...works.value, ...blueprintJobs.value.map(job => ({
  workId: `blueprint:${job.sessionId}`, blueprintSessionId: job.sessionId, title: job.title,
  summary: job.error, genreName: job.genre, status: job.status, lastEditedAt: job.updatedAt
}))])
function openWorkCard(work) {
  if (work.blueprintSessionId) return router.push({ path: '/works/create/ai', query: { generation: work.blueprintSessionId } })
  return goWork(work.workId)
}
const orderTone = status => status === 'delivering' ? 'ochre' : status === 'completed' ? 'indigo' : 'cinnabar'
const stepClass = (order, index) => { const current = orderStepIndex(order.status); return index < current ? 'done' : index === current ? 'current' : '' }
const filtered = computed(() => {
  const query = keyword.value.trim()
  const inPeriod = workRecencyFilter(recency.value)
  return sortWorksDesc(shelfWorks.value).filter(work =>
    inPeriod(workEditedAt(work)) &&
    (!query || (work.title + ' ' + (work.summary || '')).includes(query)) &&
    (!status.value || work.status === status.value || (status.value === 'revision' && work.status === 'rejected'))
  )
})
// 首页的「创作与上传」占一个位置。
const pageCount = computed(() => Math.ceil((filtered.value.length + 1) / pageSize.value))
const pageWorks = computed(() => {
  const size = pageSize.value
  const start = Math.max(0, (page.value - 1) * size - 1)
  return filtered.value.slice(start, page.value === 1 ? size - 1 : start + size)
})
watch([keyword, status, recency, pageSize], () => { page.value = 1 })
watch(pageCount, count => { page.value = Math.min(page.value, count) })
const todos = ref([])
const orderPending = ref(true)
const orderError = ref('')
const recent = computed(() => sortWorksDesc(works.value).slice(0, 4))
const summary = computed(() => {
  const items = filtered.value
  const generating = items.filter(work => work.status === 'generating').length
  return `${periodLabel.value} · ${items.length} 部${generating ? ` · 生成中 ${generating}` : ''} · 草稿 ${items.filter(w => w.status === 'draft').length} · 审核中 ${items.filter(w => w.status === 'reviewing').length} · 待修改 ${items.filter(w => ['revision', 'rejected'].includes(w.status)).length} · 审核通过 ${items.filter(w => w.status === 'published').length}`
})
let jobTimer
let jobVersion = 0
async function loadBlueprintJobs() {
  clearTimeout(jobTimer)
  const version = ++jobVersion
  try {
    const jobs = await api.value.listBlueprintJobs()
    if (version !== jobVersion) return
    blueprintJobs.value = jobs.filter(job => job.sessionId && Object.hasOwn(blueprintStates, job.status))
  } catch (failure) {
    if (version !== jobVersion) return
    if (isAuthFailure(failure)) {
      await handleError(failure)
      return
    }
  }
  if (version === jobVersion && blueprintJobs.value.some(job => job.status === 'generating')) {
    jobTimer = setTimeout(loadBlueprintJobs, 3000)
  }
}
async function load() {
  pending.value = true; error.value = ''
  try { works.value = await api.value.listWorks(); failedCovers.value = {} }
  catch (failure) { error.value = failure.message || '作品加载失败'; await handleError(failure) }
  finally { pending.value = false }
}
async function loadTodo() {
  orderPending.value = true; orderError.value = ''
  try { todos.value = await loadTodoOrders(api.value, 'seller') }
  catch (failure) { orderError.value = failure.message || '订单加载失败'; await handleError(failure) }
  finally { orderPending.value = false }
}
watch(() => route.query.start, consumeStart)
onMounted(() => {
  load(); loadBlueprintJobs(); loadTodo(); consumeStart()
  window.addEventListener('blueprint-jobs-changed', loadBlueprintJobs)
})
onBeforeUnmount(() => {
  ++jobVersion
  clearTimeout(jobTimer)
  window.removeEventListener('blueprint-jobs-changed', loadBlueprintJobs)
})
defineExpose({ loadTodo })
</script>
<style scoped>
.workspace-main { container: work-shelf / inline-size; }
.workspace-main .work-shelf-head { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; }
.work-shelf-head .more { grid-column: -2 / -1; grid-row: 1; white-space: nowrap; }
.work-shelf-head .filters {
  position: absolute;
  z-index: 8;
  inset: 100% 1px auto;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr));
  align-items: end;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--rule);
  border-radius: var(--card-radius);
  background: var(--paper-2);
  box-shadow: 0 8px 20px rgb(45 37 21 / 12%);
}
.work-shelf-head .field { min-width: 0; font-size: 13px; }
.work-shelf-head .field :is(input, select) { width: 100%; height: 36px; padding: 5px 8px; }
.work-shelf-head .filters > button { justify-self: end; height: 36px; }
@container work-shelf (min-width: 880px) {
  .workspace-main .work-shelf-head { grid-template-columns: fit-content(42%) minmax(0, 1fr) auto; align-items: center; }
  .work-shelf-head .filters {
    grid-area: 1 / 2 / 2 / 3;
    inset: 0;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr) minmax(0, 1fr) auto;
    align-content: center;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
  }
}
.work-pager { margin-top: 18px; }
.worklist {
  --work-card-height: clamp(154px, calc((100dvh - 294px) / 3), 192px);
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(3, var(--work-card-height));
  gap: 12px;
  margin: 0;
}
.grid-empty { grid-column: 1 / -1; align-self: start; }
.workspace-main .workitem {
  grid-template-columns: min(34%, calc((var(--work-card-height) - 26px) * .75)) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  height: var(--work-card-height);
  gap: 12px;
  padding: 12px;
  border-radius: 12px;
}
.workitem[data-reviewing="false"] { background: color-mix(in srgb, var(--paper-2) 60%, var(--ochre-w)); }
.workspace-main .workitem .work-cover { min-height: 0; aspect-ratio: 3 / 4; border: 0; border-radius: 8px; }
.workspace-main .workitem .work-cover .stamp { width: 42px; height: 42px; font-size: 11px; }
.cover-spinner {
  position: absolute;
  z-index: 2;
  right: 8px;
  bottom: 8px;
  width: 21px;
  height: 21px;
  border: 2px solid rgb(44 74 82 / 24%);
  border-top-color: var(--indigo);
  border-radius: 50%;
  animation: cover-spin 1s linear infinite;
}
@keyframes cover-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .cover-spinner { animation: none; }
}
.workitem .work-copy { padding: 0; }
.workitem .work-title { display: block; }
.workspace-main .workitem .work-title h3 { font-size: 16px; line-height: 1.35; }
.workspace-main .workitem .work-kind { display: block; overflow: hidden; text-overflow: ellipsis; font-size: 12px; line-height: 1.35; }
.workspace-main .workitem .work-synopsis { margin-top: 5px; -webkit-line-clamp: 2; line-clamp: 2; font-size: 13px; line-height: 1.4; }
.workitem .work-foot { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 3px; padding-top: 5px; }
.workspace-main .workitem .work-meta { max-width: 100%; font-size: 11px; }
.workspace-main .workitem .work-foot .btn { width: auto; max-width: 100%; overflow: hidden; text-overflow: ellipsis; padding: 3px 8px; font-size: 12px; }
@media (min-width: 1181px) {
  .workspace-main { max-height: calc(100dvh - 108px); }
}
@media (max-width: 1180px) {
  .worklist { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .worklist { grid-template-columns: minmax(0, 1fr); }
}

.workspace-switch { display: flex; flex-wrap: wrap; align-items: baseline; gap: 22px; }
.workspace-switch h2 { margin: 0; }
.workspace-switch button { position: relative; border: 0; padding: 0 0 4px; background: none; color: var(--ink-3); font: inherit; cursor: pointer; }
.workspace-switch button[aria-pressed="true"] { color: var(--ink); }
.workspace-switch button[aria-pressed="true"]::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: var(--cinnabar); }
.workspace-switch button:focus-visible { outline: 2px solid var(--indigo); outline-offset: 3px; }
.desk-workspace > .aside-block { padding: 12px 14px; border: 1px solid var(--rule); border-radius: 12px; background: color-mix(in srgb, var(--paper-2) 60%, var(--ochre-w)); }
.desk-workspace .todo-item { border-radius: 8px; }
.todo-list { max-height: min(320px, 35vh); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--rule-2) transparent; }
.todo-list:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.activity-list summary { display: flex; align-items: center; justify-content: space-between; cursor: pointer; list-style: none; }
.activity-list summary::-webkit-details-marker { display: none; }
.activity-list summary h3 { margin: 0; }
.activity-list summary::after { content: '⌄'; color: var(--ink-3); font-size: 16px; }
.activity-list[open] summary::after { transform: rotate(180deg); }
.activity-list summary:focus-visible { outline: 2px solid var(--indigo); outline-offset: 3px; }
.activity-list .aside-log { display: grid; gap: 7px; margin-top: 10px; }
.activity-list .aside-log > li {
  padding: 8px 10px;
  border: 1px solid var(--rule);
  border-radius: 8px;
  background: rgb(255 255 255 / 75%);
  transition: background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease;
}
@media (hover: hover) {
  .activity-list .aside-log > li:hover {
    background: var(--ochre-w);
    border-color: color-mix(in srgb, var(--rule), #aa8448 35%);
    box-shadow: 0 3px 9px rgb(86 62 32 / 12%);
    transform: translateY(-2px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .activity-list .aside-log > li { transition: none; }
  .activity-list .aside-log > li:hover { transform: none; }
}
.order-todo .todo-order-head { display: flex; align-items: center; gap: 8px; justify-content: space-between; margin: 0; }
.order-todo .todo-order-head b { min-width: 0; overflow-wrap: anywhere; }
.order-todo .todo-order-head em { flex: none; border-radius: 999px; padding: 2px 9px; background: var(--indigo-wash); color: var(--indigo); border: 1px solid rgba(44, 74, 82, .25); font-size: 12px; font-style: normal; }
.order-todo[data-tone="cinnabar"] .todo-order-head em { background: var(--cinnabar-w); color: var(--cinnabar); border-color: rgba(176, 58, 46, .25); }
.order-todo[data-tone="ochre"] .todo-order-head em { background: var(--ochre-w); color: var(--ochre); border-color: rgba(168, 119, 41, .28); }
.order-todo .todo-progress { display: flex; gap: 3px; margin-top: 10px; }
.order-todo .todo-progress span { flex: 1; margin: 0; border-top-color: var(--rule); text-align: center; font-size: 10px; color: var(--ink-3); }
.order-todo .todo-progress span::before { content: ""; display: block; margin-bottom: 4px; border-top: 3px solid; border-top-color: inherit; border-radius: 999px; }
.order-todo .todo-progress span.done { border-top-color: var(--indigo-dim); color: var(--indigo); }
.order-todo .todo-progress span.current { border-top-color: var(--cinnabar); color: var(--cinnabar); font-weight: 600; }
.order-todo[data-tone="ochre"] .todo-progress span.current { border-top-color: var(--ochre); color: var(--ochre); }
.order-todo[data-tone="indigo"] .todo-progress span.current { border-top-color: var(--indigo); color: var(--indigo); }
</style>
