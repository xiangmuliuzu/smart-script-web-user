<template>
  <div>
    <PortalLayer v-model="visible" class="messages-drawer" :title="drawerSession ? drawerSessionTitle : '会话消息'" size="min(1040px, 96vw)">
      <template v-if="drawerSession" #header="{ titleId, titleClass }">
        <div class="drawer-session-header">
          <button ref="sessionBackButton" type="button" class="back-icon-btn" aria-label="返回会话消息" title="返回会话消息" @click="backToMessages">
            <el-icon aria-hidden="true"><Back /></el-icon>
          </button>
          <h2 :id="titleId" :class="titleClass">{{ drawerSessionTitle }}</h2>
        </div>
      </template>
      <CooperationPanel v-if="drawerSession" :key="drawerSession.sessionId" class="drawer-sessions" embedded initial-tab="session"
                        :demand-sessions="drawerSession.demand" :initial-session-id="drawerSession.sessionId" />
      <div v-else class="inbox">
        <nav ref="inboxNavElement" class="inbox-nav" aria-label="消息分类">
          <button v-for="item in inboxNav" :key="item.value" type="button" :aria-selected="section === item.value" @click="pickSection(item.value)">
            <span>{{ item.label }}</span><em v-if="item.count != null">{{ item.count }}</em>
          </button>
        </nav>
        <section class="inbox-card" :aria-label="currentSectionLabel">
          <div class="inbox-head">
            <h2>{{ currentSectionLabel }}<span v-if="sectionCountText" class="count">{{ sectionCountText }}</span></h2>
            <button type="button" class="btn quiet sm" :disabled="reading || !unreadCount" @click="readAll">{{ reading ? '处理中…' : '全部标为已读' }}</button>
          </div>
          <div ref="inboxItems" class="inbox-items" :style="{ '--inbox-row-height': rowHeight(section) + 'px' }">
            <LoadState :pending="pending" :error="error" :retry="retryPage" :empty="!pending && !error && !rows.length" :empty-text="emptyText" />
            <template v-if="isMessageSection && !pending && !error">
              <div v-for="message in sectionMessages" :key="message.messageId" class="msg" role="button" tabindex="0" :data-unread="!message.isRead" @click="openMessage(message)" @keydown.enter.prevent="openMessage(message)"><span class="top"><b :title="message.title">{{ message.title }}</b><time>{{ dateText(message.createTime).slice(5) }}</time></span><p>{{ message.content }}</p><button v-if="actionJumpOf(message)" class="msg-link" type="button" @click.stop="jumpAction(message)">{{ actionJumpOf(message).label }}</button></div>
            </template>
            <div v-if="section === 'todo' && !pending && !error && rows.length" class="todo-list" role="region" aria-label="订单待办列表" tabindex="0">
              <button v-for="order in rows" :key="order.orderId" class="todo-item order-todo" :data-tone="orderTone(order.status)" @click="openPanel('cooperation', 'order', order.orderNo || order.workTitle || '')"><span class="todo-order-head"><b :title="order.workTitle">《{{ order.workTitle || '订单#' + order.orderId }}》</b><em>{{ orderStatusLabel(order.status) }}</em></span><span class="todo-meta">订单号：{{ order.orderNo || '#' + order.orderId }} · {{ money(Number(order.amount || 0) / 100) }}</span><span class="todo-progress"><span v-for="(step, i) in orderSteps" :key="step" :class="stepClass(order, i)">{{ step }}</span></span></button>
            </div>
            <ul v-if="section === 'recent' && !pending && !error && rows.length" class="aside-log recent-log"><li v-for="work in rows" :key="work.workId" role="button" tabindex="0" @click="openRecent(work)" @keydown.enter.prevent="openRecent(work)"><time>{{ dateText(workEditedAt(work)) }}</time><span class="recent-summary"><span :title="work.title">{{ work.title }}</span><span>· {{ stateOf(work.status).label }}</span></span></li></ul>
          </div>
          <div class="inbox-page-controls">
            <el-pagination v-if="pageSize && activeTotal > pageSize" :aria-label="currentSectionLabel + '分页'" small layout="prev, pager, next" :pager-count="5" :disabled="pending" :current-page="page" :page-size="pageSize" :total="activeTotal" @update:current-page="changePage" />
          </div>
        </section>
      </div>
    </PortalLayer>
    <PortalLayer v-model="detailVisible" :title="selected?.title || '通知详情'" modal><p class="cost">{{ dateText(selected?.createTime) }}</p><p class="notification-content">{{ selected?.content }}</p></PortalLayer>
  </div>
</template>
<script setup>
import { computed, defineAsyncComponent, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Back } from '@element-plus/icons-vue'
import { usePortal } from '../../utils/portal.js'
import { dateText, money, workEditedAt, stateOf } from '../../utils/creator.js'
import { loadTodoOrderPage, orderStatusLabel, orderSteps, orderStepIndex } from '../../utils/orderTodo.js'
import { useInboxPages } from '../../utils/useInboxPages.js'
import PortalLayer from '../../components/PortalLayer.vue'
import LoadState from '../../components/LoadState.vue'
const CooperationPanel = defineAsyncComponent(() => import('./Cooperation.vue'))
const props = defineProps({ modelValue: Boolean, target: Object })
const emit = defineEmits(['update:modelValue'])
const { api, handleError, refreshUnread, unread, tradeUnread, goWork, openPanel, openRightsLanding } = usePortal()
const router = useRouter()
const visible = computed({ get: () => props.modelValue, set: value => emit('update:modelValue', value) })
const reading = ref(false)
const detailVisible = ref(false)
const selected = ref(null)
const section = ref('all')
const drawerSession = ref(null)
const drawerSessionTitle = computed(() => drawerSession.value?.demand ? '任务会话' : '交易会话')
const sessionBackButton = ref(null)
const inboxNavElement = ref(null)
const inboxItems = ref(null)
const rowHeight = category => category === 'todo' ? 112 : category === 'recent' ? 64 : 104
const messageTypes = { trade: 'TRADE_NOTICES', copyright: 'RIGHTS_NOTICES' }
const { rows, totals, page, pageSize, pending, error, load, cancel } = useInboxPages((category, params) => {
  if (category === 'todo') return loadTodoOrderPage(api.value, 'seller', params)
  if (category === 'recent') return api.value.listRecentWorks(params)
  return api.value.listMessagePage({ ...params, type: messageTypes[category] })
}, handleError, inboxItems, rowHeight)
const isMessageSection = computed(() => ['all', 'trade', 'copyright'].includes(section.value))
const sectionMessages = computed(() => isMessageSection.value ? rows.value : [])
const pageUnread = computed(() => sectionMessages.value.filter(message => !message.isRead).length)
const unreadCount = computed(() => Math.max(unread.value, pageUnread.value))
const activeTotal = computed(() => totals.value[section.value] ?? 0)
const inboxNav = computed(() => [
  { value: 'all', label: '全部消息', count: totals.value.all },
  { value: 'session', label: '交易会话', count: tradeUnread.value || null },
  { value: 'trade', label: '交易通知', count: totals.value.trade },
  { value: 'copyright', label: '版权印章', count: totals.value.copyright },
  { value: 'todo', label: '待办事项', count: totals.value.todo },
  { value: 'recent', label: '最近动态', count: totals.value.recent }
])
const currentSectionLabel = computed(() => inboxNav.value.find(item => item.value === section.value)?.label || '全部消息')
const sectionCountText = computed(() => {
  if (pending.value || error.value) return ''
  if (section.value === 'todo') return `${activeTotal.value} 项待办`
  if (section.value === 'recent') return `${activeTotal.value} 条动态`
  return `${activeTotal.value} 条 · 本页未读 ${pageUnread.value}`
})
const emptyText = computed(() => ({ trade: '暂无交易通知', copyright: '暂无版权印章通知', todo: '暂无待处理订单。', recent: '暂无最近动态' })[section.value] || '还没有新的通知')
const orderTone = status => status === 'delivering' ? 'ochre' : status === 'completed' ? 'indigo' : 'cinnabar'
const stepClass = (order, index) => { const current = orderStepIndex(order.status); return index < current ? 'done' : index === current ? 'current' : '' }
const retryPage = () => load(section.value, page.value)
function changePage(target) {
  if (pending.value || target === page.value) return
  load(section.value, target)
}
async function pickSection(value) {
  if (value === 'session') {
    cancel()
    drawerSession.value = {}
    await nextTick()
    sessionBackButton.value?.focus()
    return
  }
  if (section.value === value) return
  section.value = value
  load(value)
}
async function backToMessages() {
  drawerSession.value = null
  retryPage()
  await nextTick()
  inboxNavElement.value?.querySelector('button[aria-selected="true"]')?.focus()
}
function openRecent(work) { return goWork(work.workId) }
async function readAll() {
  if (reading.value) return
  reading.value = true
  try { await api.value.readAllMessages(); sectionMessages.value.forEach(m => { m.isRead = true }); await refreshUnread() }
  catch (failure) { await handleError(failure) }
  finally { reading.value = false }
}
async function openMessage(message) {
  const markReadBackground = () => {
    if (message.isRead) return
    message.isRead = true
    api.value.readMessage(message.messageId).then(() => refreshUnread()).catch(() => {})
  }
  if (message.businessType === 'WORK' && message.businessId) {
    markReadBackground()
    visible.value = false
    await goWork(message.businessId)
    return
  }
  if (message.workId) {
    markReadBackground()
    visible.value = false
    await goWork(message.workId)
    return
  }
  if (message.panel) {
    markReadBackground()
    visible.value = false
    openPanel(message.panel, message.tab)
    return
  }
  try {
    const [detail] = await Promise.all([
      api.value.getMessage(message.messageId),
      message.isRead ? Promise.resolve() : api.value.readMessage(message.messageId).catch(() => null)
    ])
    if (!message.isRead) { message.isRead = true; refreshUnread() }
    selected.value = { ...message, content: detail?.content || message.content }
    detailVisible.value = true
  } catch (failure) { await handleError(failure) }
}
// 交易域通知跳转：与企业端同一契约（businessType → 我的合作对应 Tab），
// 并从正文抽单号（INQ/ORD/CTC…）预填目标 Tab 的搜索框，直达具体记录。
const TRADE_JUMP = {
  INQUIRY: { tab: 'inquiry', label: '查看询盘 →' },
  ORDER: { tab: 'order', label: '查看订单 →' },
  CONTRACT: { tab: 'contract', label: '查看合同 →' },
  // 任务域通知跳顶级页签 /demand，不再进合作抽屉
  DEMAND: { demand: true, label: '查看任务 →' },
}
// 版权 / 印章：对齐 App notification_landing 与后端 RightsStatusNotifyService
// type=SEAL|COPYRIGHT，businessType=SEAL|COPYRIGHT_APPLY|COPYRIGHT_CERT，businessId 即落地主键。
const RIGHTS_JUMP = {
  SEAL: { kind: 'seal', label: '查看印章 →' },
  COPYRIGHT_APPLY: { kind: 'apply', label: '查看申请 →' },
  COPYRIGHT_CERT: { kind: 'cert', label: '查看证书 →' },
}
function tradeJumpOf(message) {
  return message && message.type === 'TRANSACTION' && message.businessId ? TRADE_JUMP[message.businessType] : null
}
function rightsJumpOf(message) {
  if (!message?.businessId) return null
  if (message.type === 'SEAL' || message.businessType === 'SEAL') return RIGHTS_JUMP.SEAL
  if (message.type === 'COPYRIGHT' || message.businessType === 'COPYRIGHT_APPLY' || message.businessType === 'COPYRIGHT_CERT') {
    return RIGHTS_JUMP[message.businessType] || RIGHTS_JUMP.COPYRIGHT_APPLY
  }
  return null
}
function actionJumpOf(message) {
  return tradeJumpOf(message) || rightsJumpOf(message)
}
function bizNoOf(message) {
  const m = `${message.title || ''} ${message.content || ''}`.match(/\b(?:INQ|ORD|CTC)[A-Za-z0-9-]+\b/)
  return m ? m[0] : ''
}
function markReadQuiet(message) {
  if (message.isRead) return
  message.isRead = true
  api.value.readMessage(message.messageId).then(() => refreshUnread()).catch(() => { /* 标记失败不打断跳转 */ })
}
async function jumpAction(message) {
  const rights = rightsJumpOf(message)
  if (rights) {
    markReadQuiet(message)
    visible.value = false
    if (typeof openRightsLanding === 'function') await openRightsLanding(rights.kind, message.businessId)
    else if (rights.kind === 'seal') openPanel('seal')
    else openPanel('rights', rights.kind === 'cert' ? 'certs' : 'apply')
    return
  }
  const jump = tradeJumpOf(message)
  if (!jump) return
  markReadQuiet(message)
  visible.value = false
  if (jump.demand) {
    return router.push(`/demand/${encodeURIComponent(message.businessId)}`)
  }
  openPanel('cooperation', jump.tab, bizNoOf(message))
}
watch([visible, () => props.target], ([open, target]) => {
  if (!open) return cancel()
  drawerSession.value = target?.section === 'session' ? target : null
  if (drawerSession.value) return cancel()
  if (target) section.value = inboxNav.value.some(item => item.value === target.section) ? target.section : 'all'
  load(section.value)
}, { immediate: true })
</script>
<style scoped>
:global(.el-drawer.portal-drawer.messages-drawer > .el-drawer__body) {
  display: block;
  overflow-y: auto;
  padding: clamp(12px, 2vw, 24px);
}
:global(.el-drawer.portal-drawer.messages-drawer > .el-drawer__body:has(> .drawer-sessions)) {
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  overflow: hidden;
}
.drawer-session-header { display: flex; align-items: center; gap: 12px; flex: 1; }
.drawer-session-header h2 { margin: 0; }
.drawer-sessions { display: grid; grid-template-rows: minmax(0, 1fr); }
.drawer-sessions :deep(.session-layout) { height: 100%; }
/* div.msg 沿用全局 .msg 样式，补上可点击观感；跳转链按钮与企业端 notice-link 同构 */
.inbox { height: 100%; grid-template-rows: minmax(0, 1fr); align-items: stretch; }
.inbox-nav { align-self: start; }
.inbox-card { display: flex; flex-direction: column; min-height: 0; }
.inbox-head { flex: none; }
.inbox-head h2 { min-width: 0; line-height: 22px; }
.inbox-head .btn { flex: none; }
.inbox-head .count { line-height: 18px; }
.inbox-items { flex: 1; min-height: var(--inbox-row-height); }
.inbox-page-controls { flex: 0 0 36px; display: flex; align-items: end; justify-content: center; }
.inbox-items > .msg { box-sizing: border-box; height: var(--inbox-row-height); padding: 8px 2px; cursor: pointer; }
.msg .top b, .todo-order-head b, .todo-meta, .recent-summary > span:first-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.msg .top b { line-height: 20px; }
.msg .top time { white-space: nowrap; }
.msg p { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; line-height: 18px; }
.msg-link { margin-top: 6px; padding: 0; border: 0; background: none; color: var(--link, var(--indigo)); font-size: 12.5px; cursor: pointer }
.msg-link:hover { text-decoration: underline }
.inbox-card .cost { color: var(--ink-3); font-size: 12.5px; }
.todo-list, .recent-log { display: grid; gap: 8px; margin: 0; padding: 0; }
.todo-list { max-height: none; }
.todo-item { box-sizing: border-box; height: calc(var(--inbox-row-height) - 8px); display: block; width: 100%; text-align: left; background: var(--paper-2); border: 1px solid var(--rule); border-radius: 8px; padding: 11px 13px; cursor: pointer; transition: border-color .15s, background .15s; }
.todo-item:hover { border-color: var(--indigo-dim); background: var(--indigo-wash); }
.todo-item b { display: block; font-size: 13px; line-height: 1.55; font-weight: 600; }
.todo-item[data-tone="cinnabar"] b { color: var(--cinnabar); }
.todo-item[data-tone="ochre"] b { color: var(--ochre); }
.todo-item[data-tone="indigo"] b { color: var(--indigo); }
.todo-item > span { display: block; margin-top: 5px; font-size: 11.5px; color: var(--ink-3); line-height: 1.55; }
.order-todo .todo-order-head { display: flex; align-items: center; gap: 8px; justify-content: space-between; margin: 0; }
.order-todo .todo-order-head em { flex: none; border-radius: 999px; padding: 2px 9px; background: var(--indigo-wash); color: var(--indigo); border: 1px solid var(--rule-2); font-size: 12px; font-style: normal; font-weight: 700; }
.order-todo[data-tone="cinnabar"] .todo-order-head em { background: var(--cinnabar-w); color: var(--cinnabar); border-color: #eccdc4; }
.order-todo[data-tone="ochre"] .todo-order-head em { background: var(--bamboo-w); color: var(--bamboo); border-color: #c5d9e8; }
.order-todo .todo-progress { display: flex; gap: 3px; margin-top: 10px; }
.order-todo .todo-progress span { flex: 1; margin: 0; border-top-color: var(--rule); text-align: center; font-size: 10px; color: var(--ink-3); }
.order-todo .todo-progress span::before { content: ""; display: block; margin-bottom: 4px; border-top: 3px solid; border-top-color: inherit; border-radius: 999px; }
.order-todo .todo-progress span.done { border-top-color: var(--indigo-dim); color: var(--indigo); }
.order-todo .todo-progress span.current { border-top-color: var(--cinnabar); color: var(--cinnabar); font-weight: 600; }
.order-todo[data-tone="ochre"] .todo-progress span.current { border-top-color: var(--bamboo); color: var(--bamboo); }
.order-todo[data-tone="indigo"] .todo-progress span.current { border-top-color: var(--indigo); color: var(--indigo); }
.recent-log { list-style: none; }
.recent-log li { box-sizing: border-box; height: calc(var(--inbox-row-height) - 8px); padding: 6px 13px; border: 1px solid var(--rule); border-radius: 8px; background: var(--paper-2); font-size: 12.5px; color: var(--ink-2); line-height: 1.6; cursor: pointer; transition: border-color .15s, background .15s; }
.recent-log li:hover { border-color: var(--indigo-dim); background: var(--indigo-wash); }
.recent-log time { display: block; margin-bottom: 3px; font-size: 11px; color: var(--ink-3); font-variant-numeric: tabular-nums; }
.recent-summary { display: flex; gap: 4px; white-space: nowrap; }
@media (max-width: 980px) {
  .inbox { grid-template-rows: auto minmax(0, 1fr); gap: 12px; }
}
@media (max-width: 600px) {
  .inbox-head h2 { display: flex; flex-direction: column; gap: 3px; min-height: 43px; }
  .inbox-head .count { margin-left: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
}
</style>
