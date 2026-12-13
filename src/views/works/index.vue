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
        <RightsFilters inline default-open>
          <form class="toolbar script-filter-form" role="search" @submit.prevent>
            <div class="script-filter-options">
              <div class="field"><select v-model="recency" aria-label="最近编辑时间"><option v-for="option in workRecencyOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></div>
              <button type="button" class="btn quiet sm" @click="resetFilters">重置</button>
            </div>
            <div class="field search-field"><input v-model="keyword" placeholder="输入书名或简介" type="search" aria-label="搜索作品" /></div>
          </form>
        </RightsFilters>
        <button type="button" class="btn" :disabled="!canCreate" @click="startCreate = true">创作与上传</button>
      </div>
    </header>

    <WorkPager v-model:page="page" :page-count="pageCount">
      <template #before-grid>
        <div class="stats" role="group" aria-label="剧本统计">
          <button v-for="item in statsItems" :key="item.value" type="button" class="stat" :aria-selected="status === item.value ? 'true' : 'false'" @click="pickStatus(item.value)">
            <span class="k">{{ item.label }}</span><span class="n">{{ item.count }}<small> 部</small></span>
          </button>
        </div>
        <div v-if="!canCreate" class="note info capability-note">实名认证通过后即可上传作品与使用 AI 创作。<button class="text-button" @click="openPanel('account', 'profile')">查看个人资料 →</button></div>
        <LoadState :pending="pending" :error="error" :retry="load" />
      </template>

      <template v-if="!pending && !error" #default>
        <div class="worklist">
          <div v-for="work in pageWorks" :key="work.workId" class="workitem-cell">
            <button class="workitem" :data-reviewing="work.status === 'reviewing'" @click="openWorkCard(work)">
              <span class="work-cover" :class="{ 'script-cover': !hasCover(work) }">
                <img v-if="hasCover(work)" :src="avatarUrl(work.cover)" alt="" loading="lazy" decoding="async" @error="failedCovers[work.workId] = work.cover" />
                <template v-else><span class="script-slip">{{ work.title }}</span><span class="bg-glyph" aria-hidden="true">{{ work.title?.slice(0, 1) }}</span></template>
                <span v-if="work.status === 'generating'" class="cover-spinner" role="img" aria-label="生成中"></span>
                <span v-else class="stamp" :data-s="work.status === 'published' && work.shelfStatus === 'on_shelf' ? 'passed' : cardState(work).stamp">{{ work.status === 'published' && work.shelfStatus === 'on_shelf' ? '已上架' : cardState(work).label }}</span>
              </span>
              <span class="work-copy"><span class="work-title"><h3>{{ work.title }}</h3><span class="work-kind">{{ work.blueprintSessionId ? 'AI 起稿' : workType(work.workType) }} · {{ work.genreName || '未分类' }}</span></span><span class="work-synopsis">{{ work.summary || (work.blueprintSessionId ? cardState(work).label : '故事还在酝酿中，继续写下你的下一章。') }}</span><span class="work-foot"><span class="work-meta">{{ work.episodeCount != null ? work.episodeCount + ' 章 · ' : '' }}{{ work.blueprintSessionId ? '' : words(work.wordCount) + ' · ' }}更新于 {{ dateText(workEditedAt(work)).slice(5) }}</span><span class="btn sm" :class="{ quiet: !['revision', 'rejected', 'failed'].includes(work.status) }">{{ cardState(work).action }}</span></span></span>
            </button>
            <button v-if="!work.blueprintSessionId" type="button" class="work-del" :aria-label="`删除作品《${work.title}》`" @click="askDelete(work)">删除</button>
          </div>
          <LoadState v-if="!pageWorks.length" class="grid-empty" empty :empty-text="hasFilters ? '没有找到符合当前筛选的作品' : '你的故事，从第一部作品开始。'">
            <button v-if="recency" class="btn sm quiet" type="button" @click="recency = 0">查看全部时间</button>
          </LoadState>
        </div>
      </template>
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
      <div class="order-tools" :class="{ 'with-seal-action': orderTab === 'seal' }">
        <div ref="orderToolbar" class="order-toolbar"></div>
        <div v-if="orderTab === 'seal'" ref="sealActionTarget" class="seal-header-action"></div>
      </div>
    </header>
    <PortalTabs class="order-tabs" :model-value="orderTab" :items="orderTabs" label="订单分类" @update:model-value="goModuleTab" />
    <SealPanel v-if="orderTab === 'seal'" ref="sealPanelRef" embedded :action-target="sealActionTarget" />
    <CooperationPanel v-else embedded :initial-tab="orderTab" :order-search="orderTab === 'order' ? orderSearch : ''" :initial-keyword="orderTab === 'inquiry' ? orderSearch : ''" :initial-order-role="orderTab === 'order' && route.query.role === 'buyer' ? 'buyer' : 'seller'" :initial-order-id="orderTab === 'order' ? String(route.query.orderId || '') : ''" />
  </div>

  <StartCreateDialog v-if="startCreate || startDialogMounted" ref="startDialog" v-model="startCreate" />
  <WorkDelete v-if="deleteVisible" v-model="deleteVisible" :work="deleteTarget" @deleted="onWorkDeleted" />
</template>
<script setup>
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { isAuthFailure } from '../../auth.js'
import { usePortal } from '../../utils/portal.js'
import { avatarUrl } from '../../utils/avatarUrl.js'
import { stateOf, words, dateText, workEditedAt } from '../../utils/creator.js'
import { defaultWorkRecency, workRecencyRange, workRecencyOptions } from '../../utils/workRecency.js'
import LoadState from '../../components/LoadState.vue'
import PortalTabs from '../../components/PortalTabs.vue'
import WorkPager from '../../components/WorkPager.vue'
import { useWorkPageSize } from '../../utils/workPageSize.js'
import RightsFilters from '../panels/RightsFilters.vue'
const RightsPanel = defineAsyncComponent(() => import('../panels/Rights.vue'))
const CooperationPanel = defineAsyncComponent(() => import('../panels/Cooperation.vue'))
const SealPanel = defineAsyncComponent(() => import('../panels/seal/SealPanel.vue'))
const VideosPanel = defineAsyncComponent(() => import('./VideosPanel.vue'))
const StartCreateDialog = defineAsyncComponent(() => import('./StartCreateDialog.vue'))
const WorkDelete = defineAsyncComponent(() => import('./Delete.vue'))
const { api, canCreate, goWork, openPanel, handleError } = usePortal()
const route = useRoute()
const router = useRouter()
const WORKS_PATH = '/works'
// module 由 /works 的 query 驱动，默认剧本；详情页 /works/:id 的高亮由 layout 目录处理。
const MODULES = ['scripts', 'videos', 'copyright', 'finance', 'orders']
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
const sealActionTarget = ref(null)
provide('rightsToolbar', orderToolbar)
provide('rightsToolbarInHeader', true)
const rightsRef = ref(null)
const sealPanelRef = ref(null)
const startCreate = ref(false)
const startDialogMounted = ref(false)
watch(startCreate, open => { if (open) startDialogMounted.value = true })
const startDialog = ref(null)
// 作品墙删除：卡片是整块按钮，删除入口做成卡片右下角的独立按钮。
const deleteVisible = ref(false)
const deleteTarget = ref(null)
function askDelete(work) {
  deleteTarget.value = work
  deleteVisible.value = true
}
function onWorkDeleted() {
  const deletedId = deleteTarget.value?.workId
  if (deletedId != null) {
    works.value = works.value.filter(item => item.workId !== deletedId)
    if (total.value > 0) total.value -= 1
  }
  load({ background: true })
}
const works = ref([])
const failedCovers = ref({})
const pending = ref(true)
const error = ref('')
const keyword = ref('')
const status = ref('')
const recency = ref(defaultWorkRecency)
const scriptStatusOptions = [
  { value: '', label: '全部剧本' },
  { value: 'draft', label: '草稿' },
  { value: 'reviewing', label: '审核中' },
  { value: 'published', label: '审核通过' },
  { value: 'revision', label: '待修改' }
]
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
function openWorkCard(work) {
  if (work.blueprintSessionId) return router.push({ path: '/works/create/ai', query: { generation: work.blueprintSessionId } })
  return goWork(work.workId)
}
function pickStatus(value) { status.value = value }
function resetFilters() { keyword.value = ''; status.value = ''; recency.value = defaultWorkRecency }
const hasFilters = computed(() => Boolean(keyword.value.trim() || status.value || recency.value))
const counts = ref({})
const allCount = computed(() => Object.values(counts.value).reduce((sum, count) => sum + Number(count), 0))
const statsItems = computed(() => scriptStatusOptions.map(option => ({
  ...option,
  count: option.value ? Number(counts.value[option.value] || 0) + (option.value === 'revision' ? Number(counts.value.rejected || 0) : 0) : allCount.value
})))
const total = ref(0)
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))
const pageWorks = computed(() => works.value.map(work => work.blueprintSessionId ? { ...work, workId: `blueprint:${work.blueprintSessionId}` } : work))
// 旧编辑页 /works/create?entry=import 重定向后会带 ?start=import：自动打开导入表单并清掉 query。
function consumeStart() {
  const requested = String(route.query.start || '')
  if (!requested) return
  if (activeModule.value !== 'scripts') return
  startDialogMounted.value = true
  startCreate.value = true
  nextTick(() => startDialog.value?.startAt(requested))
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
let pollTimer
let filterTimer
let loadVersion = 0
let loadedOnce = false
async function load({ background = false } = {}) {
  if (activeModule.value !== 'scripts') return
  clearTimeout(pollTimer)
  const version = ++loadVersion
  if (!background && !loadedOnce) { pending.value = true; error.value = '' }
  else if (!background) { error.value = '' }
  try {
    const result = await api.value.listWorksPage({ pageNum: page.value, pageSize: pageSize.value,
      shelf: true, status: status.value === 'revision' ? 'revision,rejected' : status.value,
      keyword: keyword.value.trim(), ...workRecencyRange(recency.value) })
    if (version !== loadVersion) return
    total.value = Number(result.total) || 0
    counts.value = result.counts || {}
    if (page.value > pageCount.value) { page.value = pageCount.value; return }
    works.value = result.list || []
    loadedOnce = true
  } catch (failure) {
    if (version !== loadVersion) return
    if (!background) error.value = failure.message || '作品加载失败'
    if (!background || isAuthFailure(failure)) await handleError(failure)
  } finally {
    if (version === loadVersion) {
      pending.value = false
      if (works.value.some(work => work.blueprintSessionId && work.status === 'generating')) {
        pollTimer = setTimeout(() => {
          if (document.visibilityState === 'visible') load({ background: true })
          else pollTimer = setTimeout(() => load({ background: true }), 5000)
        }, 3000)
      }
    }
  }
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
watch(keyword, () => {
  if (activeModule.value !== 'scripts') return
  ++loadVersion
  clearTimeout(pollTimer)
  clearTimeout(filterTimer)
  filterTimer = setTimeout(() => {
    filterTimer = undefined
    if (page.value === 1) load()
    else page.value = 1
  }, 180)
})
watch([status, recency, pageSize], () => {
  if (activeModule.value !== 'scripts') return
  ++loadVersion
  clearTimeout(pollTimer)
  clearTimeout(filterTimer)
  filterTimer = undefined
  if (page.value === 1) load()
  else page.value = 1
})
watch(page, () => { if (!filterTimer) load() })
watch(activeModule, module => {
  if (module === 'scripts') load({ background: loadedOnce })
  else {
    ++loadVersion
    clearTimeout(pollTimer)
    clearTimeout(filterTimer)
    filterTimer = undefined
  }
}, { immediate: true })
const onBlueprintJobsChanged = () => load({ background: true })
onMounted(() => {
  consumeStart(); consumeLanding()
  window.addEventListener('blueprint-jobs-changed', onBlueprintJobsChanged)
})
onBeforeUnmount(() => {
  ++loadVersion
  clearTimeout(pollTimer)
  clearTimeout(filterTimer)
  window.removeEventListener('blueprint-jobs-changed', onBlueprintJobsChanged)
})
</script>
<style scoped>
.scripts-page .stats { border-radius: var(--radius); overflow: hidden; }
.scripts-page .stat:first-child { padding-left: 22px; }
.scripts-page .stat:focus-visible { outline-offset: -3px; }
.order-tabs { justify-content: center; }
.orders-page .filter-page-head { --header-tools-width: 560px; }
.order-tools { min-width: 0; container-type: inline-size; }
.order-tools.with-seal-action { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 12px; --filter-side-space: 150px; }
.seal-header-action { display: flex; justify-content: flex-end; }
.scripts-page .filter-page-head { --header-tools-width: 600px; }
.scripts-page .head-actions { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 12px; min-width: 0; container-type: inline-size; --filter-side-space: 150px; }
.scripts-page .head-actions > .btn { white-space: nowrap; }
.script-filter-form { display: grid; gap: 8px; width: 400px; max-width: 100%; margin: 0; }
.script-filter-options { display: grid; grid-template-columns: minmax(0, 100px) auto; justify-content: end; align-items: center; gap: 8px; }
.script-filter-form .field { min-width: 0; }
.script-filter-form .field > :is(input, select) { height: 32px; margin: 0; padding-inline: 8px; }
.script-filter-options .btn { height: 32px; white-space: nowrap; }
@media (max-width: 1180px) {
  .order-tools.with-seal-action { align-items: start; }
  .scripts-page .head-actions { align-items: start; }
}
@media (max-width: 360px) {
  .script-filter-options { grid-template-columns: minmax(0, 1fr); }
  .script-filter-options .btn { justify-self: end; }
}
.worklist {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-auto-rows: 1fr;
  gap: 16px;
  margin: 0;
}
.grid-empty { grid-column: 1 / -1; align-self: start; }
.workitem-cell { position: relative; display: grid; min-width: 0; }
.workitem-cell > .workitem { height: 100%; }
.work-del {
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 2;
  padding: 2px 8px;
  border: 1px solid var(--rule-2);
  border-radius: 6px;
  background: var(--paper);
  color: var(--cinnabar);
  font-size: 11px;
  line-height: 1.7;
  cursor: pointer;
}
.work-del:hover { border-color: var(--cinnabar); }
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
@media (max-width:760px) {
  .scripts-page .stats { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); margin-bottom: 8px; }
  .scripts-page .stats > .stat { align-items: center; padding: 6px 4px; text-align: center; }
}
@media (max-width:720px) {
  .worklist { grid-template-columns: minmax(0, 1fr); }
  .workitem { grid-template-columns: 108px minmax(0, 1fr); }
}
</style>
