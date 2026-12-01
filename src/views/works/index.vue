<template>
  <!-- 剧本：整页宽版作品墙（待办与最近动态已迁入「消息」模块） -->
  <div v-if="activeModule === 'scripts'" class="work-page scripts-page">
    <header class="page-head filter-page-head">
      <div class="page-head-copy">
        <p class="page-kicker">创作 · 剧本</p>
        <h1>剧本</h1>
        <p class="page-note">所有稿件都在这里：继续写下一章、查看审核进度，或从空白作品与已完成草稿开始。</p>
      </div>
      <div class="head-actions">
        <RightsFilters inline>
          <form class="toolbar script-filter-form" role="search" @submit.prevent>
            <div class="script-filter-options">
              <div class="field"><select v-model="status" aria-label="作品状态"><option value="">全部状态</option><option value="generating">生成中</option><option value="draft">草稿</option><option value="failed">生成失败</option><option value="reviewing">审核中</option><option value="revision">待修改</option><option value="published">审核通过</option></select></div>
              <div class="field"><select v-model="recency" aria-label="最近编辑时间"><option v-for="option in workRecencyOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></div>
              <button type="button" class="btn quiet sm" @click="resetFilters">重置</button>
            </div>
            <div class="field search-field"><input v-model="keyword" placeholder="输入书名或简介" type="search" aria-label="搜索作品" /></div>
          </form>
        </RightsFilters>
        <button type="button" class="btn" :disabled="!canCreate" @click="startCreate = true">创作与上传</button>
      </div>
    </header>

    <div class="stats" role="group" aria-label="剧本统计">
      <button v-for="item in statsItems" :key="item.key" type="button" class="stat" :aria-selected="status === item.status ? 'true' : 'false'" @click="pickStatus(item.status)">
        <span class="k">{{ item.label }}</span><span class="n">{{ item.count }}<small> 部</small></span>
      </button>
    </div>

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
  </div>

  <VideosPanel v-else-if="activeModule === 'videos'" />

  <!-- 版权 / 收益：RightsPanel 整页模式（自带 page-head 与 tabs） -->
  <RightsPanel v-else-if="activeModule === 'copyright'" ref="rightsRef" embedded mode="copyright" :initial-tab="panelTab('apply')" :works="works" />
  <RightsPanel v-else-if="activeModule === 'finance'" ref="rightsRef" embedded mode="finance" :initial-tab="panelTab('settle')" :works="works" />

  <!-- 订单：订单 / 合同 / 印章 / 询盘 -->
  <div v-else-if="activeModule === 'orders'" class="work-page orders-page">
    <header class="page-head filter-page-head">
      <div class="page-head-copy">
        <p class="page-kicker">交易 · 订单</p>
        <h1>订单</h1>
        <p class="page-note">从询盘、合同签署到付款、交割与印章，所有交易记录按同一链路集中查看。</p>
      </div>
      <div ref="orderToolbar" class="order-toolbar"></div>
    </header>
    <div class="tabs order-tabs" role="tablist" aria-label="订单分类">
      <button v-for="item in orderTabs" :key="item.value" type="button" role="tab" :aria-selected="orderTab === item.value" :tabindex="orderTab === item.value ? 0 : -1" @click="goModuleTab(item.value)">{{ item.label }}</button>
    </div>
    <SealPanel v-if="orderTab === 'seal'" ref="sealPanelRef" embedded />
    <CooperationPanel v-else embedded :initial-tab="orderTab" :order-search="orderTab === 'order' ? orderSearch : ''" :initial-keyword="orderTab === 'inquiry' ? orderSearch : ''" :initial-order-role="orderTab === 'order' && route.query.role === 'buyer' ? 'buyer' : 'seller'" :initial-order-id="orderTab === 'order' ? String(route.query.orderId || '') : ''" />
  </div>

  <!-- 消息：系统消息、待办与最近动态 -->
  <MessagesPanel v-else-if="activeModule === 'inbox'" embedded />

  <StartCreateDialog ref="startDialog" v-model="startCreate" />
</template>
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isAuthFailure } from '../../auth.js'
import { usePortal } from '../../utils/portal.js'
import { avatarUrl } from '../../utils/avatarUrl.js'
import { stateOf, words, dateText, sortWorksDesc, workEditedAt } from '../../utils/creator.js'
import { defaultWorkRecency, workRecencyFilter, workRecencyOptions } from '../../utils/workRecency.js'
import LoadState from '../../components/LoadState.vue'
import WorkPager from '../../components/WorkPager.vue'
import { useWorkPageSize } from '../../utils/workPageSize.js'
import RightsPanel from '../panels/Rights.vue'
import RightsFilters from '../panels/RightsFilters.vue'
import CooperationPanel from '../panels/Cooperation.vue'
import MessagesPanel from '../panels/Messages.vue'
import SealPanel from '../panels/seal/SealPanel.vue'
import VideosPanel from './VideosPanel.vue'
import StartCreateDialog from './StartCreateDialog.vue'
const { api, canCreate, goWork, openPanel, handleError } = usePortal()
const route = useRoute()
const router = useRouter()
const WORKS_PATH = '/works'
// module 由 /works 的 query 驱动，默认剧本；详情页 /works/:id 的高亮由 layout 目录处理。
const MODULES = ['scripts', 'videos', 'copyright', 'finance', 'orders', 'inbox']
const activeModule = computed(() => MODULES.includes(String(route.query.module)) ? String(route.query.module) : 'scripts')
const panelTab = fallback => {
  const tab = String(route.query.tab || '')
  return tab || fallback
}
const orderTabs = [
  { value: 'order', label: '订单' },
  { value: 'contract', label: '合同' },
  { value: 'seal', label: '印章' },
  { value: 'inquiry', label: '询盘' }
]
const orderTab = computed(() => orderTabs.some(item => item.value === String(route.query.tab)) ? String(route.query.tab) : 'order')
const orderSearch = computed(() => String(route.query.q || ''))
const orderToolbar = ref(null)
provide('rightsToolbar', orderToolbar)
provide('rightsToolbarInHeader', true)
const rightsRef = ref(null)
const sealPanelRef = ref(null)
const startCreate = ref(false)
const startDialog = ref(null)
const works = ref([])
const blueprintJobs = ref([])
const failedCovers = ref({})
const pending = ref(true)
const error = ref('')
const keyword = ref('')
const status = ref('')
const recency = ref(defaultWorkRecency)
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
// 统计条读取全部真实作品，不随搜索/筛选变化，避免点开状态后数量被自己过滤掉。
const statsItems = computed(() => {
  const items = shelfWorks.value
  return [
    { key: 'all', label: '全部剧本', status: '', count: items.length },
    { key: 'draft', label: '草稿', status: 'draft', count: items.filter(work => work.status === 'draft').length },
    { key: 'reviewing', label: '审核中', status: 'reviewing', count: items.filter(work => work.status === 'reviewing').length },
    { key: 'published', label: '审核通过', status: 'published', count: items.filter(work => work.status === 'published').length },
    { key: 'revision', label: '待修改', status: 'revision', count: items.filter(work => ['revision', 'rejected'].includes(work.status)).length }
  ]
})
function pickStatus(value) { status.value = value; page.value = 1 }
function resetFilters() { keyword.value = ''; status.value = ''; recency.value = defaultWorkRecency; page.value = 1 }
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
watch(pageCount, count => { page.value = Math.min(Math.max(1, page.value), Math.max(1, count)) })
// 旧编辑页 /works/create?entry=import 重定向后会带 ?start=import：自动打开导入表单并清掉 query。
function consumeStart() {
  const requested = String(route.query.start || '')
  if (!requested) return
  if (activeModule.value !== 'scripts') return
  startCreate.value = true
  startDialog.value?.startAt(requested)
  const query = { ...route.query }
  delete query.start
  router.replace({ path: route.path, query }).catch(() => {})
}
// 跨模块落地：版权/印章站内信与交割直达通过 query 主键进入，消费后从地址栏移除，避免刷新重复弹窗。
async function consumeLanding() {
  const query = route.query
  const applyId = query.applyId, certId = query.certId, deliveryOrderId = query.deliveryOrderId, sealId = query.sealId
  if (!applyId && !certId && !deliveryOrderId && !sealId) return
  await nextTick()
  const strip = async key => {
    const next = { ...route.query }
    delete next[key]
    await router.replace({ path: route.path, query: next }).catch(() => {})
  }
  if (applyId && rightsRef.value?.openApplyById) { await rightsRef.value.openApplyById(String(applyId)); await strip('applyId') }
  else if (certId && rightsRef.value?.openCert) { await rightsRef.value.openCert(String(certId)); await strip('certId') }
  else if (deliveryOrderId && rightsRef.value?.openDeliveryByOrder) { await rightsRef.value.openDeliveryByOrder(String(deliveryOrderId)); await strip('deliveryOrderId') }
  else if (sealId && sealPanelRef.value?.openById) { await sealPanelRef.value.openById(String(sealId)); await strip('sealId') }
}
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
function goModuleTab(tab) {
  const query = { ...route.query, module: 'orders', tab }
  delete query.applyId; delete query.certId; delete query.deliveryOrderId; delete query.sealId
  if (tab !== 'order') { delete query.orderId; delete query.role }
  return router.push({ path: WORKS_PATH, query })
}
watch(() => route.query.start, consumeStart)
watch([() => route.query.module, () => route.query.tab, () => route.query.applyId, () => route.query.certId, () => route.query.deliveryOrderId, () => route.query.sealId], consumeLanding)
watch([rightsRef, sealPanelRef], consumeLanding)
onMounted(() => {
  load(); loadBlueprintJobs(); consumeStart(); consumeLanding()
  window.addEventListener('blueprint-jobs-changed', loadBlueprintJobs)
})
onBeforeUnmount(() => {
  ++jobVersion
  clearTimeout(jobTimer)
  window.removeEventListener('blueprint-jobs-changed', loadBlueprintJobs)
})
</script>
<style scoped>
.scripts-page .stats { border-radius: var(--radius); overflow: hidden; }
.scripts-page .stat:first-child { padding-left: 22px; }
.scripts-page .stat:focus-visible { outline-offset: -3px; }
.order-tabs { justify-content: center; }
.orders-page .filter-page-head { --header-tools-width: 560px; }
.order-toolbar { min-width: 0; container-type: inline-size; }
.scripts-page .filter-page-head { --header-tools-width: 600px; }
.scripts-page .head-actions { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 12px; min-width: 0; container-type: inline-size; --filter-side-space: 150px; }
.scripts-page .head-actions > .btn { white-space: nowrap; }
.script-filter-form { display: grid; gap: 8px; width: 400px; max-width: 100%; margin: 0; }
.script-filter-options { display: grid; grid-template-columns: repeat(2, minmax(0, 100px)) auto; justify-content: end; align-items: center; gap: 8px; }
.script-filter-form .field { min-width: 0; }
.script-filter-form .field > :is(input, select) { height: 32px; margin: 0; padding-inline: 8px; }
.script-filter-options .btn { height: 32px; white-space: nowrap; }
@media (max-width: 1180px) {
  .scripts-page .head-actions { align-items: start; }
}
@media (max-width: 360px) {
  .script-filter-options { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .script-filter-options .btn { grid-column: 2; justify-self: end; }
}
.worklist {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-auto-rows: 1fr;
  gap: 16px;
  margin: 0;
}
.grid-empty { grid-column: 1 / -1; align-self: start; }
.workitem {
  display: grid;
  grid-template-columns: min(36%, 146px) minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  min-height: 188px;
  gap: 14px;
  padding: 12px;
  border-radius: 12px;
}
.workitem[data-reviewing="false"] { background: var(--paper-2); }
/* 只收圆角，不写 border 简写：否则会覆盖全局 .work-cover.script-cover 的 1px 冷蓝灰装帧边框。 */
.workitem .work-cover { min-height: 0; aspect-ratio: 3 / 4; border-radius: 8px; }
.workitem .work-cover .stamp { width: 42px; height: 42px; font-size: 11px; }
.cover-spinner {
  position: absolute;
  z-index: 2;
  right: 8px;
  bottom: 8px;
  width: 21px;
  height: 21px;
  border: 2px solid rgb(36 78 107 / 24%);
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
.workitem .work-title h3 { font-size: 16px; line-height: 1.35; }
.workitem .work-kind { display: block; overflow: hidden; text-overflow: ellipsis; font-size: 12px; line-height: 1.35; }
.workitem .work-synopsis { margin-top: 6px; -webkit-line-clamp: 3; line-clamp: 3; font-size: 13px; line-height: 1.5; }
.workitem .work-foot { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: start; gap: 4px; padding-top: 6px; }
.workitem .work-meta { max-width: 100%; font-size: 11px; }
.workitem .work-foot .btn { width: auto; max-width: 100%; overflow: hidden; text-overflow: ellipsis; padding: 3px 8px; font-size: 12px; }
@media (max-width:1180px) {
  .worklist { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width:720px) {
  .worklist { grid-template-columns: minmax(0, 1fr); }
  .workitem { grid-template-columns: 108px minmax(0, 1fr); }
}
</style>
