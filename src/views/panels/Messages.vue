<template>
  <div :class="embedded ? 'work-page messages-page' : ''">
    <header v-if="embedded" class="page-head">
      <div class="page-head-copy">
        <p class="page-kicker">工作台 · 消息</p>
        <h1>消息</h1>
        <p class="page-note">查看通知、交易会话、待办与最近动态。交易与版权通知可跳到对应记录。</p>
      </div>
      <div v-if="section !== 'session'" class="head-actions"><button type="button" class="btn quiet" :disabled="reading || !messages.some(m => !m.isRead)" @click="readAll">{{ reading ? '处理中…' : '全部标为已读' }}</button></div>
    </header>

    <PortalLayer v-model="visible" :inline="embedded" :class="{ 'messages-drawer': !embedded }" :title="drawerSessions ? '交易会话' : '会话消息'" size="min(1040px, 96vw)">
      <template v-if="drawerSessions" #header="{ titleId, titleClass }">
        <div class="drawer-session-header">
          <button ref="sessionBackButton" type="button" class="btn quiet sm" @click="backToMessages">
            <el-icon aria-hidden="true"><ArrowLeft /></el-icon>返回
          </button>
          <h2 :id="titleId" :class="titleClass">交易会话</h2>
        </div>
      </template>
      <CooperationPanel v-if="drawerSessions" class="drawer-sessions" embedded initial-tab="session" />
      <div v-else class="inbox">
        <nav ref="inboxNavElement" class="inbox-nav" aria-label="消息分类">
          <button v-for="item in inboxNav" :key="item.value" type="button" :aria-selected="section === item.value" @click="pickSection(item.value)">
            <span>{{ item.label }}</span><em v-if="item.count != null">{{ item.count }}</em>
          </button>
        </nav>
        <section class="inbox-card" :aria-label="currentSectionLabel">
          <div class="inbox-head">
            <h2>{{ currentSectionLabel }}<span v-if="sectionCountText" class="count">{{ sectionCountText }}</span></h2>
            <button v-if="!embedded && section !== 'session'" type="button" class="btn quiet sm" :disabled="reading || !unreadCount" @click="readAll">{{ reading ? '处理中…' : '全部标为已读' }}</button>
          </div>
          <CooperationPanel v-if="section === 'session'" class="inbox-sessions" embedded initial-tab="session" :initial-session-id="sessionId" />
          <LoadState v-if="section === 'all' || section === 'trade' || section === 'copyright'" :pending="pending || messagesLoading" :error="error" :retry="load" :empty="!pending && !messagesLoading && !error && !sectionMessages.length" :empty-text="emptyText" />
          <template v-if="(section === 'all' || section === 'trade' || section === 'copyright') && !pending && !error">
            <div v-for="message in sectionMessages" :key="message.messageId" class="msg" role="button" tabindex="0" :data-unread="!message.isRead" @click="openMessage(message)" @keydown.enter.prevent="openMessage(message)"><span class="top"><b>{{ message.title }}</b><time>{{ dateText(message.createTime).slice(5) }}</time></span><p>{{ message.content }}</p><button v-if="actionJumpOf(message)" class="msg-link" type="button" @click.stop="jumpAction(message)">{{ actionJumpOf(message).label }}</button></div>
          </template>
          <template v-if="section === 'todo'">
            <LoadState v-if="orderPending || orderError" :pending="orderPending" :error="orderError" :retry="loadTodo" loading-text="正在加载订单…" />
            <div v-if="!orderPending && !orderError && todos.length" class="todo-list" role="region" aria-label="订单待办列表" tabindex="0">
              <button v-for="order in todos" :key="order.orderId" class="todo-item order-todo" :data-tone="orderTone(order.status)" @click="openPanel('cooperation', 'order', order.orderNo || order.workTitle || '')"><span class="todo-order-head"><b>《{{ order.workTitle || '订单#' + order.orderId }}》</b><em>{{ orderStatusLabel(order.status) }}</em></span><span>订单号：{{ order.orderNo || '#' + order.orderId }} · {{ money(Number(order.amount || 0) / 100) }}</span><span class="todo-progress"><span v-for="(step, i) in orderSteps" :key="step" :class="stepClass(order, i)">{{ step }}</span></span></button>
            </div>
            <p v-if="!orderPending && !orderError && !todos.length" class="cost">暂无待处理订单。</p>
          </template>
          <template v-if="section === 'recent'">
            <ul class="aside-log recent-log"><li v-for="work in recent" :key="work.workId" role="button" tabindex="0" @click="openRecent(work)" @keydown.enter.prevent="openRecent(work)"><time>{{ dateText(workEditedAt(work)) }}</time>{{ work.title }} · {{ stateOf(work.status).label }}</li></ul>
            <p v-if="!pending && !recent.length" class="cost">暂无最近动态</p>
          </template>
        </section>
      </div>
    </PortalLayer>
    <PortalLayer v-model="detailVisible" :title="selected?.title || '通知详情'" modal><p class="cost">{{ dateText(selected?.createTime) }}</p><p class="notification-content">{{ selected?.content }}</p></PortalLayer>
  </div>
</template>
<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft } from '@element-plus/icons-vue'
import { usePortal } from '../../utils/portal.js'
import { dateText, money, sortWorksDesc, workEditedAt, stateOf } from '../../utils/creator.js'
import { loadTodoOrders, orderStatusLabel, orderSteps, orderStepIndex } from '../../utils/orderTodo.js'
import PortalLayer from '../../components/PortalLayer.vue'
import LoadState from '../../components/LoadState.vue'
import CooperationPanel from './Cooperation.vue'
// embedded=工作台整页消息模块：左侧分类、右侧消息 / 待办 / 最近动态。
const props = defineProps({ modelValue: Boolean, embedded: Boolean })
const emit = defineEmits(['update:modelValue'])
const { api, handleError, refreshUnread, tradeUnread, goWork, goWorksModule, openPanel, openRightsLanding } = usePortal()
const route = useRoute()
const router = useRouter()
const visible = computed({ get: () => props.modelValue, set: value => emit('update:modelValue', value) })
const messages = ref([])
const pending = ref(false)
const messagesLoading = ref(true)
const reading = ref(false)
const error = ref('')
const detailVisible = ref(false)
const selected = ref(null)
const sessionId = computed(() => props.embedded ? String(route.query.sessionId || '') : '')
const popupSection = ref('all')
const drawerSessions = ref(false)
const sessionBackButton = ref(null)
const inboxNavElement = ref(null)
const works = ref([])
const worksPending = ref(true)
const todos = ref([])
const orderPending = ref(true)
const orderError = ref('')
const TRADE_TYPES = ['ORDER', 'INQUIRY', 'CONTRACT', 'TRADE', 'QUOTE']
const RIGHTS_TYPES = ['COPYRIGHT', 'SEAL', 'COPYRIGHT_APPLY', 'COPYRIGHT_CERT']
const isTradeMessage = message => message.type === 'TRANSACTION' || TRADE_TYPES.includes(message.businessType)
const isRightsMessage = message => ['COPYRIGHT', 'SEAL'].includes(message.type) || RIGHTS_TYPES.includes(message.businessType)
const tradeMessages = computed(() => messages.value.filter(isTradeMessage))
const rightsMessages = computed(() => messages.value.filter(isRightsMessage))
const unreadCount = computed(() => messages.value.filter(message => !message.isRead).length)
const recent = computed(() => sortWorksDesc(works.value).slice(0, 6))
const inboxNav = computed(() => [
  { value: 'all', label: '全部消息', count: messages.value.length },
  { value: 'session', label: '交易会话', count: tradeUnread.value || null },
  { value: 'trade', label: '交易通知', count: tradeMessages.value.length },
  { value: 'copyright', label: '版权印章', count: rightsMessages.value.length },
  { value: 'todo', label: '待办事项', count: orderPending.value || orderError.value ? null : todos.value.length },
  { value: 'recent', label: '最近动态', count: worksPending.value ? null : recent.value.length }
])
const section = computed(() => {
  if (!props.embedded) return popupSection.value
  return inboxNav.value.some(item => item.value === route.query.tab) ? route.query.tab : 'all'
})
const sectionMessages = computed(() => section.value === 'trade' ? tradeMessages.value : section.value === 'copyright' ? rightsMessages.value : messages.value)
const currentSectionLabel = computed(() => inboxNav.value.find(item => item.value === section.value)?.label || '全部消息')
const sectionCountText = computed(() => {
  if (section.value === 'session') return tradeUnread.value ? `${tradeUnread.value} 条未读` : ''
  if (section.value === 'todo') return orderPending.value ? '加载中…' : `${todos.value.length} 项待办`
  if (section.value === 'recent') return worksPending.value ? '加载中…' : `${recent.value.length} 条动态`
  return `${sectionMessages.value.length} 条 · 未读 ${sectionMessages.value.filter(message => !message.isRead).length}`
})
const emptyText = computed(() => section.value === 'trade' ? '暂无交易通知' : section.value === 'copyright' ? '暂无版权通知' : '还没有新的通知')
const orderTone = status => status === 'delivering' ? 'ochre' : status === 'completed' ? 'indigo' : 'cinnabar'
const stepClass = (order, index) => { const current = orderStepIndex(order.status); return index < current ? 'done' : index === current ? 'current' : '' }
async function load() { pending.value = true; error.value = ''; try { messages.value = await api.value.listMessages() } catch (failure) { error.value = failure.message; await handleError(failure) } finally { pending.value = false; messagesLoading.value = false } }
// 分类切换时就地刷新消息与订单待办，避免停在旧分类上看不到最新通知。
async function pickSection(value) {
  if (props.embedded) return goWorksModule('inbox', value === 'all' ? '' : value)
  if (value === 'session') {
    drawerSessions.value = true
    await nextTick()
    sessionBackButton.value?.focus()
    return
  }
  popupSection.value = value
}
async function backToMessages() {
  drawerSessions.value = false
  await nextTick()
  inboxNavElement.value?.querySelector('button[aria-selected="true"]')?.focus()
}
watch(section, value => {
  if (value === 'all' || value === 'trade' || value === 'copyright') load()
  else if (value === 'todo' && !todos.value.length) loadTodo()
  else if (value === 'recent' && !works.value.length) loadWorks()
})
async function loadWorks() {
  worksPending.value = true
  try { works.value = await api.value.listWorks() }
  catch { works.value = [] }
  finally { worksPending.value = false }
}
async function loadTodo() {
  orderPending.value = true; orderError.value = ''
  try { todos.value = await loadTodoOrders(api.value, 'seller') }
  catch (failure) { orderError.value = failure.message || '订单加载失败' }
  finally { orderPending.value = false }
}
function openRecent(work) { return goWork(work.workId) }
async function readAll() {
  if (reading.value) return
  reading.value = true
  try { await api.value.readAllMessages(); messages.value.forEach(m => { m.isRead = true }); await refreshUnread() }
  catch (failure) { await handleError(failure) }
  finally { reading.value = false }
}
async function openMessage(message) {
  try {
    const detail = await api.value.getMessage(message.messageId)
    await api.value.readMessage(message.messageId); message.isRead = true; await refreshUnread()
    if (message.businessType === 'WORK' && message.businessId) { visible.value = false; await goWork(message.businessId) }
    else if (message.workId) { visible.value = false; await goWork(message.workId) }
    else if (message.panel) { visible.value = false; openPanel(message.panel, message.tab) }
    else { selected.value = { ...message, content: detail?.content || message.content }; detailVisible.value = true }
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
async function markReadQuiet(message) {
  try { await api.value.readMessage(message.messageId); message.isRead = true; await refreshUnread() } catch { /* 标记失败不打断跳转 */ }
}
async function jumpAction(message) {
  const rights = rightsJumpOf(message)
  if (rights) {
    await markReadQuiet(message)
    visible.value = false
    if (typeof openRightsLanding === 'function') await openRightsLanding(rights.kind, message.businessId)
    else if (rights.kind === 'seal') openPanel('seal')
    else openPanel('rights', rights.kind === 'cert' ? 'certs' : 'apply')
    return
  }
  const jump = tradeJumpOf(message)
  if (!jump) return
  await markReadQuiet(message)
  visible.value = false
  if (jump.demand) {
    return router.push(`/demand/${encodeURIComponent(message.businessId)}`)
  }
  openPanel('cooperation', jump.tab, bizNoOf(message))
}
watch(() => props.embedded || visible.value, open => {
  if (!open) return
  drawerSessions.value = false
  load()
  loadTodo()
  loadWorks()
}, { immediate: true })
</script>
<style scoped>
:global(.el-drawer.portal-drawer.messages-drawer > .el-drawer__body) {
  display: block;
  overflow-y: auto;
  padding: clamp(12px, 2vw, 24px);
}
.drawer-session-header { display: flex; align-items: center; gap: 12px; flex: 1; }
.drawer-session-header .btn { gap: 4px; }
.drawer-session-header h2 { margin: 0; }
.drawer-sessions { display: grid; height: 100%; min-height: 360px; }
.drawer-sessions :deep(.session-layout) { height: 100%; }
/* div.msg 沿用全局 .msg 样式，补上可点击观感；跳转链按钮与企业端 notice-link 同构 */
.msg { cursor: pointer }
.msg-link { margin-top: 6px; padding: 0; border: 0; background: none; color: var(--link, var(--indigo)); font-size: 12.5px; cursor: pointer }
.msg-link:hover { text-decoration: underline }
.inbox-card .cost { color: var(--ink-3); font-size: 12.5px; }
.inbox-sessions { margin-top: 12px; }
.todo-list { display: grid; gap: 9px; margin-top: 14px; max-height: none; }
.todo-item { display: block; width: 100%; text-align: left; background: var(--paper-2); border: 1px solid var(--rule); border-radius: 8px; padding: 11px 13px; cursor: pointer; transition: border-color .15s, background .15s; }
.todo-item:hover { border-color: var(--indigo-dim); background: var(--indigo-wash); }
.todo-item b { display: block; font-size: 13px; line-height: 1.55; font-weight: 600; }
.todo-item[data-tone="cinnabar"] b { color: var(--cinnabar); }
.todo-item[data-tone="ochre"] b { color: var(--ochre); }
.todo-item[data-tone="indigo"] b { color: var(--indigo); }
.todo-item > span { display: block; margin-top: 5px; font-size: 11.5px; color: var(--ink-3); line-height: 1.55; }
.order-todo .todo-order-head { display: flex; align-items: center; gap: 8px; justify-content: space-between; margin: 0; }
.order-todo .todo-order-head b { min-width: 0; overflow-wrap: anywhere; }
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
.recent-log { list-style: none; margin: 14px 0 0; padding: 0; display: grid; gap: 8px; }
.recent-log li { padding: 11px 13px; border: 1px solid var(--rule); border-radius: 8px; background: var(--paper-2); font-size: 12.5px; color: var(--ink-2); line-height: 1.6; cursor: pointer; transition: border-color .15s, background .15s; }
.recent-log li:hover { border-color: var(--indigo-dim); background: var(--indigo-wash); }
.recent-log time { display: block; margin-bottom: 3px; font-size: 11px; color: var(--ink-3); font-variant-numeric: tabular-nums; }
</style>
