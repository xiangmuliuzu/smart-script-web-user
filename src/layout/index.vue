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
          <button v-if="onDemand" class="topbar-link" @click="goMine"><span>我的任务</span></button>
          <button class="topbar-link" aria-label="会话消息" @click="openMessages"><span>会话消息</span><span v-if="unread" class="badge">{{ unread > 99 ? '99+' : unread }}</span></button>
          <button class="topbar-link" aria-label="平台客服" @click="openPanel('chat')"><span>平台客服</span><span v-if="chatUnread" class="badge">{{ chatUnread > 99 ? '99+' : chatUnread }}</span></button>
          <el-dropdown trigger="click" @command="accountCommand">
            <button class="avatar-btn" aria-label="账号菜单"><el-avatar class="avatar" :size="28" :src="avatarUrl(user.avatar)" :alt="displayName + '的头像'">{{ displayName.slice(0, 1) }}</el-avatar><em>{{ displayName }}</em><el-icon><ArrowDown /></el-icon></button>
            <template #dropdown><el-dropdown-menu class="portal-menu"><div class="who"><b>{{ displayName }}</b><span>{{ user.userName || '平台用户' }}</span></div><el-dropdown-item command="profile">个人资料</el-dropdown-item><el-dropdown-item command="feedback">意见反馈</el-dropdown-item><el-dropdown-item command="logout" divided :disabled="leaving">退出登录</el-dropdown-item></el-dropdown-menu></template>
          </el-dropdown>
        </div>
      </header>
      <div class="portal-shell" :class="{ 'has-rail': showRail, 'portal-shell-editor': route.meta.editor }">
        <aside v-if="showRail" class="rail" aria-label="工作台目录">
          <div class="rail-panel">
            <div class="rail-head">
              <p class="rail-title">目录</p>
              <p class="rail-sub">{{ displayName }} · 创作者</p>
            </div>
            <nav class="rail-nav" aria-label="工作台模块">
              <template v-for="group in railGroups" :key="group.label">
                <p class="rail-group">{{ group.label }}</p>
                <button v-for="item in group.items" :key="item.module" type="button" class="rail-item" :aria-current="activeModule === item.module ? 'page' : undefined" @click="goWorksModule(item.module)">
                  <span class="rail-copy"><b>{{ item.label }}</b><span>{{ item.note }}</span></span>
                  <em v-if="item.count != null">{{ item.count }}</em>
                </button>
              </template>
            </nav>
            <div class="rail-foot">
              <p>创作者服务</p>
              <span>作品、版权与收益遇到问题时，可直接联系平台客服跟进。</span>
              <button type="button" class="rail-service" @click="openPanel('chat')">联系平台客服</button>
            </div>
          </div>
        </aside>
        <main class="portal-main" :class="{ 'portal-main-editor': route.meta.editor }"><router-view v-slot="{ Component }"><component :is="Component" :key="route.path" ref="workspace" /></router-view></main>
      </div>
      <PlatformChatPanel v-if="panel === 'chat'" v-model="panelVisible" />
      <AccountPanel v-if="panel === 'account'" v-model="panelVisible" :initial-tab="panelTab" />
      <RechargePanel v-if="panel === 'recharge'" v-model="panelVisible" />
    </template>
  </div>
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, provide, ref, shallowRef } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowDown } from '@element-plus/icons-vue'
import { getInfo, isAuthFailure, logout } from '../auth.js'
import { portalKey } from '../utils/portal.js'
import { avatarUrl } from '../utils/avatarUrl.js'
import { friendlyErrorMessage } from '../utils/friendly-error.js'
import { connectRealtime, disconnectRealtime, isRealtimeConnected, onRealtime } from '../utils/realtime-socket.js'
import { asList } from '../utils/creator.js'
import LoadState from '../components/LoadState.vue'
import PlatformChatPanel from '../views/panels/PlatformChat.vue'
import AccountPanel from '../views/panels/Account.vue'
import RechargePanel from '../views/panels/Recharge.vue'
const router = useRouter()
const route = useRoute()
const api = shallowRef(null)
const user = ref(null)
const pending = ref(true)
const error = ref('')
const leaving = ref(false)
const unread = ref(0)
const chatUnread = ref(0)
const realNameStatus = ref('')
const panel = ref('')
const panelTab = ref('')
const panelVisible = ref(false)
const worksCount = ref(null)
const workspace = ref(null)
const displayName = computed(() => user.value?.nickname || user.value?.userName || '用户')
const canCreate = computed(() => user.value?.authorCapability === true)
const basePath = '/works'
// 任务广场已提升为与工作台平级的顶级页签（/demand），不展示工作台左侧目录。
const onWorks = computed(() => route.path === '/works' || route.path.startsWith('/works/'))
const onDemand = computed(() => route.path === '/demand' || route.path.startsWith('/demand/'))
const onHome = computed(() => route.path === '/')
// 常规工作台（剧本列表/详情）才挂常驻目录；Studio、AI 起稿、蓝图确认整屏编辑，任务广场与首页也不挂。
const showRail = computed(() => onWorks.value && !route.meta.editor)
const activeModule = computed(() => {
  if (route.params.id) return 'scripts'
  const module = String(route.query.module || 'scripts')
  return ['scripts', 'copyright', 'finance', 'orders', 'inbox'].includes(module) ? module : 'scripts'
})
const railGroups = computed(() => [
  { label: '创作', items: [
    { module: 'scripts', label: '剧本', note: '稿件与章节目录', count: worksCount.value },
  ] },
  { label: '交易', items: [
    { module: 'copyright', label: '版权', note: '申请 / 资产 / 证书 / 交割' },
    { module: 'finance', label: '收益', note: '结算与提现' },
    { module: 'orders', label: '订单', note: '订单 / 合同 / 印章 / 询盘' },
  ] },
])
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
// 顶栏「会话消息」与 notify 落点都进工作台整页模块；账号、客服、充值仍是抽屉。
function openPanel(name, tab, keyword = '') {
  if (name === 'messages') return openMessages()
  if (name === 'cooperation') {
    const valid = ['order', 'contract', 'inquiry', 'session'].includes(tab) ? tab : 'order'
    return goWorksModule('orders', valid, keyword ? { q: keyword } : {})
  }
  if (name === 'rights') {
    if (tab === 'settle' || tab === 'withdraw') return goWorksModule('finance', tab || 'settle')
    return goWorksModule('copyright', tab || 'apply')
  }
  if (name === 'seal') return goWorksModule('orders', 'seal')
  panelVisible.value = false; panel.value = name; panelTab.value = tab || ''; panelVisible.value = true
}
function openMessages() {
  panelVisible.value = false
  return router.push(moduleQuery('inbox'))
}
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
function goHome() { panelVisible.value = false; return router.push('/') }
function goWork(id) { panelVisible.value = false; return router.push(`${basePath}/${id}`) }
function goMine() { panelVisible.value = false; return router.push('/demand/mine') }
function goDemand() { panelVisible.value = false; return router.push('/demand') }
function goDemandDetail(id) { panelVisible.value = false; return router.push(`/demand/${id}`) }
async function handleError(failure) {
  if (isAuthFailure(failure)) { await router.replace({ path: '/login', query: { redirect: route.fullPath, ...(failure.reason === 'creator-required' ? { reason: 'creator-required' } : {}) } }); return }
  ElMessage.error(friendlyErrorMessage({ status: failure?.status, code: failure?.code, message: failure?.message }))
}
async function refreshUnread() {
  try { unread.value = Number(await api.value.unreadCount()) || 0 }
  catch (failure) { if (isAuthFailure(failure)) await handleError(failure) }
  try { chatUnread.value = Number(await api.value.chatUnreadCount()) || 0 }
  catch (failure) { if (isAuthFailure(failure)) await handleError(failure) }
}
async function refreshWorksCount() {
  try { worksCount.value = asList(await api.value.listWorks()).length }
  catch { worksCount.value = null }
}
async function load() {
  pending.value = true; error.value = ''; user.value = null
  try {
    const info = await getInfo(); user.value = info.user; api.value = await import('../api/creator.js')
    pending.value = false
    await Promise.allSettled([refreshUnread(), refreshRealName(), refreshWorksCount()])
  } catch (failure) { if (isAuthFailure(failure)) await handleError(failure); else error.value = failure.message || '暂时无法确认登录状态' }
  finally { pending.value = false }
}
async function accountCommand(command) {
  if (command !== 'logout') { openPanel('account', command); return }
  if (leaving.value) return
  leaving.value = true
  try { await logout() }
  catch { ElMessage.warning('服务端退出未成功，已清理本地登录状态') }
  finally { user.value = null; panelVisible.value = false; await router.replace('/login'); leaving.value = false }
}
provide(portalKey, { api, user, canCreate, basePath, openPanel, openDeliveryByOrder, openRightsLanding, goWork, goWorks, goHome, goMine, goDemand, goDemandDetail, handleError, refreshUnread })
async function refreshRealName() { try { realNameStatus.value = (await api.value.getRealName())?.status || '' } catch (failure) { if (isAuthFailure(failure)) await handleError(failure) } }
onMounted(load)

// 长连接在线时角标无需定时轮询：帧到达即补拉一次；断开则退回 60s 兜底轮询。
let realtimeOff = []
let unreadTimer = null
let unreadInterval = 0
function applyUnreadCadence() {
  const wanted = isRealtimeConnected() ? 60000 : 5000
  if (unreadTimer && unreadInterval === wanted) return
  clearInterval(unreadTimer)
  unreadTimer = setInterval(refreshUnread, wanted)
  unreadInterval = wanted
}
onMounted(() => {
  connectRealtime()
  applyUnreadCadence()
  realtimeOff = [
    onRealtime('connected', applyUnreadCadence),
    onRealtime('disconnected', applyUnreadCadence),
    onRealtime('reconnect', refreshUnread),
    onRealtime('notification', refreshUnread),
    onRealtime('chat', refreshUnread)
  ]
})
onBeforeUnmount(() => {
  realtimeOff.forEach(off => off())
  realtimeOff = []
  clearInterval(unreadTimer)
  disconnectRealtime()
})
</script>
