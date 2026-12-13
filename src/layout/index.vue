<template>
  <div class="creator-portal">
    <LoadState v-if="pending || error" :pending="pending" :error="error" :retry="load" />
    <template v-else-if="user && api">
      <header class="topbar">
        <button class="brand" aria-label="剧云策创作者中心" @click="goWorks"><span class="brand-mark" aria-hidden="true">剧</span><b>剧云策</b></button>
        <span class="topbar-sep" aria-hidden="true"></span>
        <nav class="topnav" aria-label="主导航">
          <button :aria-current="onWorks ? 'page' : undefined" @click="goWorks">工作台</button>
          <button :aria-current="onDemand ? 'page' : undefined" @click="goDemand">任务广场</button>
        </nav>
        <div class="topbar-right">
          <button v-if="realNameStatus && realNameStatus !== 'APPROVED'" class="chip verify-chip" @click="openPanel('account', 'profile')">⚠ 实名认证{{ realNameStatus === 'PENDING' ? '审核中' : '未完成' }}</button>
          <button v-if="onDemand" type="button" class="topbar-link" @click="goMine"><el-icon aria-hidden="true"><Tickets /></el-icon><span>我的任务</span></button>
          <button type="button" class="icon-btn" aria-label="会话消息" aria-haspopup="dialog" title="会话消息" @click="openMessages()"><el-icon aria-hidden="true"><Bell /></el-icon><span v-if="messageUnread" class="badge">{{ messageUnread > 99 ? '99+' : messageUnread }}</span></button>
          <button type="button" class="icon-btn" aria-label="平台客服" title="平台客服" @click="openPanel('chat')"><el-icon aria-hidden="true"><ChatDotRound /></el-icon><span v-if="chatUnread" class="badge">{{ chatUnread > 99 ? '99+' : chatUnread }}</span></button>
          <div class="credit-box" role="group" aria-label="积分与充值">
            <button class="credit-balance" type="button" aria-label="查看积分并充值" @click="openPanel('recharge')">
              <span>积分</span><b>{{ balanceText }}</b>
            </button>
            <button class="credit-recharge" type="button" @click="openPanel('recharge')">充值</button>
          </div>
          <el-dropdown trigger="click" @command="accountCommand">
            <button class="avatar-btn" aria-label="账号菜单"><el-avatar class="avatar" :size="28" :src="avatarUrl(user.avatar)" :alt="displayName + '的头像'">{{ displayName.slice(0, 1) }}</el-avatar><em>{{ displayName }}</em><el-icon><ArrowDown /></el-icon></button>
            <template #dropdown><el-dropdown-menu class="portal-menu"><div class="who"><b>{{ displayName }}</b><span>{{ user.userName || '平台用户' }}</span></div><el-dropdown-item command="profile">个人资料</el-dropdown-item><el-dropdown-item command="feedback">意见反馈</el-dropdown-item><el-dropdown-item command="logout" divided :disabled="leaving">退出登录</el-dropdown-item></el-dropdown-menu></template>
          </el-dropdown>
        </div>
      </header>
      <div class="portal-shell" :class="{ 'has-rail': showRail, 'rail-collapsed': railCollapsed, 'portal-shell-editor': route.meta.editor }">
        <aside v-if="showRail" class="rail" aria-label="工作台目录">
          <div class="rail-panel">
            <div v-show="!railCollapsed" class="rail-head">
              <p class="rail-title">目录</p>
              <p class="rail-sub">{{ displayName }} · 创作者</p>
            </div>
            <nav v-show="!railCollapsed" id="creator-workbench-nav" class="rail-nav" aria-label="工作台模块">
              <template v-for="group in railGroups" :key="group.label">
                <p class="rail-group">{{ group.label }}</p>
                <button v-for="item in group.items" :key="item.module" type="button" class="rail-item" :aria-current="activeModule === item.module ? 'page' : undefined" @click="goWorksModule(item.module)">
                  <span class="rail-copy"><b>{{ item.label }}</b><span>{{ item.note }}</span></span>
                </button>
              </template>
            </nav>
            <div class="rail-bottom">
              <div v-show="!railCollapsed" class="rail-foot">
                <p>创作者服务</p>
                <span>作品、版权与收益遇到问题时，可直接联系平台客服跟进。</span>
                <button type="button" class="rail-service" @click="openPanel('chat')">联系平台客服</button>
              </div>
              <button class="back-icon-btn rail-toggle" type="button" aria-controls="creator-workbench-nav" :aria-expanded="!railCollapsed" :aria-label="railToggleLabel" :title="railToggleLabel" @click="railCollapsed = !railCollapsed">
                <el-icon aria-hidden="true"><ArrowRight v-if="railCollapsed" /><ArrowLeft v-else /></el-icon>
              </button>
            </div>
          </div>
        </aside>
        <main class="portal-main" :class="{ 'portal-main-editor': route.meta.editor }"><router-view v-slot="{ Component }"><component :is="Component" :key="route.path" ref="workspace" /></router-view></main>
      </div>
      <MessagesPanel v-if="panel === 'messages'" v-model="panelVisible" :target="messageTarget" />
      <PlatformChatPanel v-if="panel === 'chat'" v-model="panelVisible" />
      <AccountPanel v-if="panel === 'account'" v-model="panelVisible" :initial-tab="panelTab" />
      <RechargePanel v-if="panel === 'recharge'" v-model="panelVisible" />
      <AiProgressBall v-if="canCreate" />
    </template>
  </div>
</template>
<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, ArrowLeft, ArrowRight, Bell, ChatDotRound, Tickets } from '@element-plus/icons-vue'
import { getInfo, getToken, isAuthFailure, logout } from '../auth.js'
import * as creatorApi from '../api/creator.js'
import { portalKey } from '../utils/portal.js'
import { createOrderFirstPage } from '../utils/orderFirstPage.js'
import { useWorkPageSize } from '../utils/workPageSize.js'
import { avatarUrl } from '../utils/avatarUrl.js'
import { friendlyErrorMessage } from '../utils/friendly-error.js'
import { connectRealtime, disconnectRealtime, isRealtimeConnected, onRealtime } from '../utils/realtime-socket.js'
import LoadState from '../components/LoadState.vue'
const MessagesPanel = defineAsyncComponent(() => import('../views/panels/Messages.vue'))
const PlatformChatPanel = defineAsyncComponent(() => import('../views/panels/PlatformChat.vue'))
const AccountPanel = defineAsyncComponent(() => import('../views/panels/Account.vue'))
const RechargePanel = defineAsyncComponent(() => import('../views/panels/Recharge.vue'))
const AiProgressBall = defineAsyncComponent(() => import('../components/AiProgressBall.vue'))
const router = useRouter()
const route = useRoute()
const api = shallowRef(creatorApi)
const user = ref(null)
const pending = ref(true)
const orderFirstPage = createOrderFirstPage(params => api.value.listOrders(params), getToken)
const orderPageSize = useWorkPageSize(2)
const error = ref('')
const leaving = ref(false)
const unread = ref(0)
const chatUnread = ref(0)
const tradeUnread = ref(0)
const messageUnread = computed(() => unread.value + tradeUnread.value)
const realNameStatus = ref('')
const balance = ref(null)
const panel = ref('')
const panelTab = ref('')
const panelVisible = ref(false)
const messageTarget = shallowRef(null)
let messageOpenRequest = 0
const workspace = ref(null)
const railCollapsed = ref(false)
const railToggleLabel = computed(() => railCollapsed.value ? '展开侧目录' : '收起侧目录')
const displayName = computed(() => user.value?.nickname || user.value?.userName || '用户')
const balanceText = computed(() => balance.value == null ? '—' : String(balance.value))
// 创作准入只看实名认证：通过后即可创作，不再有单独的创作者资格审核。
const canCreate = computed(() => realNameStatus.value === 'APPROVED')
const basePath = '/works'
// 任务广场已提升为与工作台平级的顶级页签（/demand），不展示工作台左侧目录。
const onWorks = computed(() => route.path === '/works' || route.path.startsWith('/works/'))
const onDemand = computed(() => route.path === '/demand' || route.path.startsWith('/demand/'))
// 常规工作台（剧本列表/详情）才挂常驻目录；Studio、AI 起稿、蓝图确认整屏编辑，任务广场与首页也不挂。
const showRail = computed(() => onWorks.value && !route.meta.editor)
const activeModule = computed(() => {
  if (route.path.startsWith('/works/videos')) return 'videos'
  if (route.params.id) return 'scripts'
  const module = String(route.query.module || 'scripts')
  return ['scripts', 'videos', 'copyright', 'finance', 'orders'].includes(module) ? module : 'scripts'
})
const canWarmOrders = computed(() => !pending.value && user.value && showRail.value && activeModule.value !== 'orders')
watch([canWarmOrders, orderPageSize], ([ready, size], _, onCleanup) => {
  if (!ready) return
  let idleId = null
  const timer = setTimeout(() => {
    const run = () => orderFirstPage.warm({ role: 'seller', pageNum: 1, pageSize: size })
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(run, { timeout: 2500 })
    } else run()
  }, 1500)
  onCleanup(() => {
    clearTimeout(timer)
    if (idleId != null && typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(idleId)
    }
  })
})
const railGroups = [
  { label: '创作', items: [
    { module: 'scripts', label: '剧本', note: '稿件与章节目录' },
    { module: 'videos', label: '视频', note: '视频作品目录' },
  ] },
  { label: '交易', items: [
    { module: 'orders', label: '订单', note: '订单 / 合同 / 印章 / 询盘' },
    { module: 'copyright', label: '版权', note: '申请 / 资产 / 证书 / 交割' },
    { module: 'finance', label: '收益', note: '结算与提现' },
  ] },
]
// 工作台模块路由：所有跨模块入口统一带上 query，由 workbench 消费并定位到具体记录。
function moduleQuery(module, tab = '', extra = {}) {
  const query = { module }
  if (tab) query.tab = tab
  return { path: basePath, query: { ...query, ...extra } }
}
function goWorksModule(module, tab = '', extra = {}) {
  panelVisible.value = false
  if (route.path === basePath && activeModule.value === module && (route.query.tab || '') === tab) {
    if (!Object.keys(extra).length) return Promise.resolve()
  }
  return router.push(moduleQuery(module, tab, extra))
}
function openPanel(name, tab, keyword = '') {
  if (name === 'messages') return openMessages()
  if (name === 'cooperation') {
    if (tab === 'session') return openTradeSession()
    const valid = ['order', 'contract', 'inquiry'].includes(tab) ? tab : 'order'
    return goWorksModule('orders', valid, keyword ? { q: keyword } : {})
  }
  if (name === 'rights') {
    if (['settle', 'bills', 'withdraw'].includes(tab)) return goWorksModule('finance', tab)
    return goWorksModule('copyright', tab || 'apply')
  }
  if (name === 'seal') return goWorksModule('orders', 'seal')
  panelVisible.value = false; panel.value = name; panelTab.value = tab || ''; panelVisible.value = true
}
function openMessages(target = null) {
  ++messageOpenRequest
  messageTarget.value = target
  panel.value = 'messages'
  panelVisible.value = true
}
function openTradeSession(sessionId) {
  openMessages({ section: 'session', sessionId: String(sessionId || '') })
}
async function openDemandChat(demandId) {
  const request = ++messageOpenRequest
  const source = route.fullPath
  try {
    const session = await api.value.demandChatSession(demandId)
    if (request !== messageOpenRequest || route.fullPath !== source) return
    if (!session?.sessionId) throw new Error('任务会话暂时无法打开')
    openMessages({ section: 'session', sessionId: String(session.sessionId), demand: true })
  } catch (failure) {
    if (request === messageOpenRequest && route.fullPath === source) await handleError(failure)
  }
}
// 旧消息链接回到工作台，按原分类或会话打开抽屉。
watch([() => route.fullPath, pending], async ([source, loading]) => {
  if (loading || !user.value || error.value || route.path !== basePath) return
  const { module, tab, sessionId, ...query } = route.query
  if (module !== 'inbox' && !(module === 'orders' && tab === 'session')) return
  const request = ++messageOpenRequest
  const id = tab === 'session' && typeof sessionId === 'string' && /^\d+$/.test(sessionId) ? sessionId : ''
  const session = id ? await api.value.getSessionDetail(id).catch(() => null) : null
  if (request !== messageOpenRequest || route.fullPath !== source) return
  openMessages({ section: tab || 'all', sessionId: id, demand: session?.sessionType === 'DEMAND' })
  await router.replace({ path: basePath, query, hash: route.hash })
})
async function openDeliveryByOrder(orderId) {
  if (!orderId) return
  panelVisible.value = false
  await router.push(moduleQuery('copyright', 'delivery', { deliveryOrderId: orderId }))
}
/** 版权/印章站内信落点：对齐 App notification_landing 与后端 businessType。主键随 query 进入整页模块，由工作台消费。 */
async function openRightsLanding(kind, bizId) {
  if (!bizId) return
  panelVisible.value = false
  if (kind === 'seal') return router.push(moduleQuery('orders', 'seal', { sealId: bizId }))
  const map = {
    apply: { tab: 'apply', key: 'applyId' },
    cert: { tab: 'certs', key: 'certId' },
  }
  const target = map[kind]
  if (!target) return
  return router.push(moduleQuery('copyright', target.tab, { [target.key]: bizId }))
}
// 离开编辑器或 AI 起稿流程时替换当前历史记录，避免浏览器返回再次进入已经完成的 AI 步骤。
function goWorks() { panelVisible.value = false; return router.replace(basePath) }
function goWork(id) { panelVisible.value = false; return router.push(`${basePath}/${id}`) }
function goMine() { panelVisible.value = false; return router.push('/demand/mine') }
function goDemand() { panelVisible.value = false; return router.push('/demand') }
function goDemandDetail(id) { panelVisible.value = false; return router.push(`/demand/${id}`) }
async function handleError(failure) {
  if (isAuthFailure(failure)) { await router.replace({ path: '/login', query: { redirect: route.fullPath } }); return }
  ElMessage.error(friendlyErrorMessage({ status: failure?.status, code: failure?.code, message: failure?.message }))
}
let unreadInFlight = null
async function refreshUnread() {
  if (!api.value) return
  if (unreadInFlight) return unreadInFlight
  unreadInFlight = (async () => {
    const [messages, support, trade] = await Promise.allSettled([api.value.unreadCount(), api.value.chatUnreadCount(), api.value.chatUnreadCount('TRADE')])
    if (messages.status === 'fulfilled') unread.value = Number(messages.value) || 0
    if (support.status === 'fulfilled') chatUnread.value = Number(support.value) || 0
    if (trade.status === 'fulfilled') tradeUnread.value = Number(trade.value) || 0
    const authFailure = [messages, support, trade].find(result => result.status === 'rejected' && isAuthFailure(result.reason))
    if (authFailure) await handleError(authFailure.reason)
  })().finally(() => { unreadInFlight = null })
  return unreadInFlight
}
// 顶栏积分：充值成功或任意 AI 生成结束都会广播 points-changed，立即重拉余额。
async function loadBalance() {
  if (!api.value?.getAiQuota || !user.value?.userId) return
  try { balance.value = (await api.value.getAiQuota(user.value.userId)).available }
  catch { balance.value = null }
}
async function load() {
  orderFirstPage.clear()
  pending.value = true; error.value = ''; user.value = null
  try {
    const info = await getInfo(); user.value = info.user
    pending.value = false
    Promise.allSettled([refreshUnread(), refreshRealName(), loadBalance()])
  } catch (failure) { if (isAuthFailure(failure)) await handleError(failure); else error.value = failure.message || '暂时无法确认登录状态' }
  finally { pending.value = false }
}
async function accountCommand(command) {
  if (command !== 'logout') { openPanel('account', command); return }
  if (leaving.value) return
  leaving.value = true
  orderFirstPage.clear()
  try { await logout() }
  catch { ElMessage.warning('服务端退出未成功，已清理本地登录状态') }
  finally { user.value = null; panelVisible.value = false; await router.replace('/login'); leaving.value = false }
}
provide(portalKey, { api, user, balance, loadBalance, canCreate, openPanel, openDemandChat, openTradeSession, openDeliveryByOrder, openRightsLanding, goWork, goWorks, goWorksModule, goDemandDetail, handleError, refreshUnread, unread, tradeUnread, orderFirstPage })
async function refreshRealName() { try { realNameStatus.value = (await api.value.getRealName())?.status || '' } catch (failure) { if (isAuthFailure(failure)) await handleError(failure) } }
onMounted(load)

// 余额低于「生成一集所需积分」：弹窗引导充值（AI 写稿/润色/大纲/分镜/起稿共用同一入口）。
let pointsPrompting = false
async function onPointsInsufficient(event) {
  if (pointsPrompting) return
  pointsPrompting = true
  try {
    const message = event?.detail?.message || '积分不足，生成一集约需 46 积分，请先充值'
    await ElMessageBox.confirm(message, '积分不足', {
      confirmButtonText: '去充值',
      cancelButtonText: '稍后再说',
      type: 'warning'
    })
    openPanel('recharge')
  } catch { /* 用户选择稍后再充 */ } finally {
    pointsPrompting = false
    loadBalance()
  }
}

// 长连接在线时角标无需定时轮询：帧到达即补拉一次；断开则退回 60s 兜底轮询。
let realtimeOff = []
let unreadTimer = null
let unreadInterval = 0
function applyUnreadCadence() {
  const wanted = isRealtimeConnected() ? 60000 : 5000
  if (unreadTimer && unreadInterval === wanted) return
  clearInterval(unreadTimer)
  unreadTimer = setInterval(() => {
    if (document.visibilityState === 'visible') refreshUnread()
  }, wanted)
  unreadInterval = wanted
}
function onVisibilityChange() {
  if (document.visibilityState === 'visible' && user.value) refreshUnread()
}
onMounted(() => {
  connectRealtime()
  applyUnreadCadence()
  window.addEventListener('recharge-success', loadBalance)
  window.addEventListener('points-changed', loadBalance)
  window.addEventListener('points-insufficient', onPointsInsufficient)
  document.addEventListener('visibilitychange', onVisibilityChange)
  realtimeOff = [
    onRealtime('connected', applyUnreadCadence),
    onRealtime('disconnected', applyUnreadCadence),
    onRealtime('reconnect', refreshUnread),
    onRealtime('notification', refreshUnread),
    onRealtime('chat', refreshUnread)
  ]
})
onBeforeUnmount(() => {
  window.removeEventListener('recharge-success', loadBalance)
  window.removeEventListener('points-changed', loadBalance)
  window.removeEventListener('points-insufficient', onPointsInsufficient)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  realtimeOff.forEach(off => off())
  realtimeOff = []
  clearInterval(unreadTimer)
  disconnectRealtime()
})
</script>
<style scoped>
.credit-box {
  display: flex;
  align-items: stretch;
  margin: 0 2px;
  border: 1px solid #d8c9a8;
  border-radius: 4px;
  overflow: hidden;
  background: #fffaf0;
  flex: none;
}
.credit-balance {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border: 0;
  background: transparent;
  color: var(--ink-2);
  font-size: 12.5px;
  cursor: pointer;
}
.credit-balance span { color: #8a6a35; }
.credit-balance b {
  color: #7a4f0d;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}
.credit-recharge {
  padding: 0 12px;
  border: 0;
  border-left: 1px solid #d8c9a8;
  background: var(--indigo);
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}
.credit-recharge:hover { background: #274f70; }
@media (max-width: 1180px) {
  .credit-balance { padding: 4px 8px; font-size: 12px; }
  .credit-recharge { padding: 0 9px; font-size: 12px; }
}
</style>
