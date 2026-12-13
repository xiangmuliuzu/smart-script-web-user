<template>
  <section class="conversation-page platform-service" :data-open="modelValue ? 'true' : 'false'" role="dialog" aria-modal="true" aria-label="平台客服">
    <div class="platform-chat-shell">
      <header class="workspace-page-head">
        <div class="page-head-copy">
          <h1>平台客服</h1>
          <p>向平台客服反馈问题并跟进处理进度。交易沟通请在顶部通知的「交易会话」中进行。</p>
        </div>
        <button class="workspace-page-close" type="button" @click="$emit('update:modelValue', false)">关闭</button>
      </header>
      <div class="workspace-page-body">
        <LoadState v-if="pending || error" :pending="pending" :error="error" :retry="load" />
        <!-- 没有会话时保留企业端的左右两栏结构，只在各自区域内给出空状态，不整体省略模块。 -->
        <div v-else class="conversation-layout">
          <aside class="conversation-sidebar">
            <div class="conversation-filter">
              <button type="button" class="btn light small" :disabled="starting" @click="startChat">{{ starting ? '发起中…' : '发起客服会话' }}</button>
              <button type="button" class="btn light small" :disabled="!unreadCount || marking" @click="markAllRead">全部标记为已读</button>
            </div>
            <div class="conversation-list">
              <button v-for="session in sessions" :key="session.sessionId" type="button" class="conversation-item"
                      :data-chat-session="session.sessionId" :data-active="String(String(session.sessionId) === String(activeId))" data-hidden="false"
                      @click="select(session.sessionId)">
                <el-avatar class="platform-avatar" :size="34" :src="avatarUrl(session.peerAvatar)" aria-hidden="true">{{ avatarInitial(session.peerName, '客') }}</el-avatar>
                <span class="conversation-item-copy">
                  <span class="conversation-item-main">
                    <b>{{ session.peerName || '平台服务' }}</b>
                    <i :style="{ display: session.unread ? 'inline-block' : 'none' }"></i>
                  </span>
                  <span class="conversation-item-preview">{{ session.businessName || session.lastMessage || '业务沟通' }}</span>
                  <time>{{ relativeText(session.lastMessageTime || session.createdAt) }}</time>
                </span>
              </button>
              <p v-if="!sessions.length" class="rights-note">还没有与平台客服的沟通记录，点击上方「发起客服会话」联系平台。</p>
            </div>
          </aside>

          <section class="conversation-main">
            <header class="conversation-head">
              <el-avatar class="platform-avatar" :size="40" :src="avatarUrl(active?.peerAvatar)" aria-hidden="true">{{ avatarInitial(active?.peerName, '客') }}</el-avatar>
              <div class="conversation-heading">
                <b>{{ active?.peerName || '平台客服' }}</b>
                <span>{{ active?.businessName || active?.sessionType || '业务沟通' }}</span>
                <span>{{ active ? (active.status === 2 ? '已结束' : '沟通中') + ' · 最后更新 ' + relativeText(active.lastMessageTime || active.createdAt) : '选择历史会话或直接输入发起新咨询' }}</span>
              </div>
            </header>
            <div ref="messagesBox" class="conversation-messages">
              <template v-for="{ message, marker } in timeline" :key="message.messageId || message.msgId">
                <time v-if="marker" class="conversation-time" :datetime="marker.iso">{{ marker.label }}</time>
                <div v-if="message.recalled || message.msgType === 'SYSTEM'" class="conversation-notice">
                  {{ message.recalled ? (isMine(message) ? '你撤回了一条消息' : '对方撤回了一条消息') : message.content }}
                </div>
                <div v-else class="conversation-message" :class="{ me: isMine(message) }">
                  <el-avatar class="platform-avatar" :size="36" :src="messageAvatar(message)" :alt="messageName(message)">
                    {{ avatarInitial(messageName(message), isMine(message) ? '我' : '客') }}
                  </el-avatar>
                  <div class="conversation-message-copy">
                    <div class="conversation-bubble">
                      <div v-if="message.quoteMessageId" class="conversation-quote">{{ message.quoteRecalled ? '原消息已撤回' : (message.quoteSender || '引用') + '：' + (message.quoteText || '') }}</div>
                      <div class="conversation-text">{{ message.content }}</div>
                    </div>
                    <div class="conversation-actions">
                      <button type="button" :disabled="!!quoting" @click="startQuote(message)">引用</button>
                      <button v-if="canRecall(message)" type="button" :disabled="recalling" @click="recall(message)">撤回</button>
                    </div>
                  </div>
                </div>
              </template>
              <p v-if="!messages.length" class="rights-note">{{ active ? '还没有消息记录。' : sessions.length ? '请从左侧选择一个会话。' : '暂无会话，直接输入消息即可自动发起客服会话。' }}</p>
            </div>
            <form class="conversation-compose" @submit.prevent="send">
              <div v-if="quoting" class="conversation-quoting">
                <span>引用 {{ isMine(quoting) ? '我' : quoting.senderName || '对方' }}：{{ quoting.content }}</span>
                <button type="button" aria-label="取消引用" @click="quoting = null">×</button>
              </div>
              <input v-model="draft" maxlength="500" aria-label="输入消息" :placeholder="quoting ? '回复引用消息' : '输入消息'" :disabled="active?.status === 2">
              <button class="btn" type="submit" :disabled="sending || !draft.trim() || active?.status === 2">{{ sending ? '发送中…' : '发送' }}</button>
            </form>
          </section>
        </div>
      </div>
    </div>
  </section>
</template>
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { usePortal } from '../../utils/portal.js'
import { isRealtimeConnected, onRealtime } from '../../utils/realtime-socket.js'
import LoadState from '../../components/LoadState.vue'
import { avatarUrl } from '../../utils/avatarUrl.js'
import { chatMessageDate, chatTimeline } from '../../utils/chatTime.js'
// 只承载与平台管理员的 ADMIN 会话；与作者的 TRADE 会话在「我的合作 → 会话」。
const props = defineProps({ modelValue: Boolean })
const emit = defineEmits(['update:modelValue'])
const { api, user, handleError, refreshUnread } = usePortal()
const pending = ref(false)
const error = ref('')
const sessions = ref([])
const messages = ref([])
const activeId = ref(null)
const draft = ref('')
const sending = ref(false)
const marking = ref(false)
const starting = ref(false)
const messagesBox = ref(null)
const recalling = ref(false)
let poll = null

const active = computed(() => sessions.value.find(s => String(s.sessionId) === String(activeId.value)) || null)
const unreadCount = computed(() => sessions.value.reduce((total, s) => total + (s.unread ? 1 : 0), 0))
const timeline = computed(() => chatTimeline(messages.value))
const selfName = computed(() => user.value?.nickname || user.value?.userName || '我')

function avatarInitial(name, fallback) { return Array.from(name?.trim() || fallback)[0] }
function isMine(message) {
  return user.value?.userId != null && String(message.senderId) === String(user.value.userId)
}
function messageName(message) {
  return isMine(message) ? selfName.value : message.senderName || active.value?.peerName || '平台客服'
}
function messageAvatar(message) {
  return avatarUrl(isMine(message)
    ? user.value?.avatar || message.senderAvatar
    : message.senderAvatar || active.value?.peerAvatar)
}

// 时间口径与企业端 utils/enterprise.js 完全一致：今天 HH:mm / 昨天 HH:mm / MM-DD。
function dateText(value) {
  if (!value) return '—'
  const text = String(value)
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.replace('T', ' ').slice(0, 16)
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return text
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Hong_Kong', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date)
}
const dayText = value => { const text = dateText(value); return text.length > 10 ? text.slice(0, 10) : text }
function relativeText(value) {
  if (!value) return '—'
  const text = dateText(value)
  const time = text.length > 10 ? text.slice(11, 16) : ''
  const today = dayText(new Date().toISOString())
  const day = text.slice(0, 10)
  if (day === today) return time ? '今天 ' + time : '今天'
  const yesterday = dayText(new Date(Date.now() - 86400000).toISOString())
  if (day === yesterday) return time ? '昨天 ' + time : '昨天'
  return time ? day.slice(5) + ' ' + time : day.slice(5)
}

async function load() {
  if (pending.value) return
  pending.value = true
  error.value = ''
  try {
    // 只列与平台管理员的会话；api.listSessions 已按 sessionType=ADMIN 过滤。
    sessions.value = await api.value.listSessions()
    // 对齐企业端：没有显式指定时默认定位第一个会话。
    if (!sessions.value.some(s => String(s.sessionId) === String(activeId.value))) activeId.value = sessions.value[0]?.sessionId || null
    await loadMessages()
  } catch (failure) {
    // 与企业端一致：加载失败在页面内展示错误态，不另弹 toast。
    error.value = failure.message || '加载客服会话失败'
  } finally { pending.value = false }
}
let messageRequest = 0
let loadedSession = null
watch(messagesBox, box => { if (box) box.scrollTop = box.scrollHeight }, { flush: 'post' })

async function loadMessages(forceBottom = false) {
  const id = activeId.value
  const version = ++messageRequest
  const switched = loadedSession !== id
  if (switched) messages.value = []
  if (!id) return
  try {
    const rows = await api.value.listChat(id)
    if (version !== messageRequest || id !== activeId.value) return
    const box = messagesBox.value
    const nearBottom = !box || box.scrollHeight - box.scrollTop - box.clientHeight < 72
    messages.value = rows
    loadedSession = id
    if (forceBottom || switched || nearBottom) {
      await nextTick()
      if (version === messageRequest && messagesBox.value) messagesBox.value.scrollTop = messagesBox.value.scrollHeight
    }
  } catch {
    if (version === messageRequest && switched) messages.value = []
  }
}
async function startChat() {
  if (starting.value) return
  starting.value = true
  try {
    const session = await api.value.openChat()
    await load()
    const target = session?.sessionId && sessions.value.find(s => String(s.sessionId) === String(session.sessionId))
    if (target) await select(target.sessionId)
  } catch (failure) { await handleError(failure) } finally { starting.value = false }
}
async function select(id) {
  activeId.value = id
  quoting.value = null
  await loadMessages()
  const session = sessions.value.find(s => String(s.sessionId) === String(id))
  if (session?.unread) {
    try { await api.value.readChatSession(id); session.unread = 0; await refreshUnread() } catch { /* 已读失败不打断阅读 */ }
  }
}
async function send() {
  if (sending.value || !draft.value.trim() || active.value?.status === 2) return
  sending.value = true
  try {
    // 没有活跃会话时，发送前自动发起一个客服会话再投递，输入框常驻可用。
    if (!activeId.value) {
      const session = await api.value.openChat()
      await load()
      const target = session?.sessionId && sessions.value.find(s => String(s.sessionId) === String(session.sessionId))
      activeId.value = target?.sessionId || sessions.value[0]?.sessionId || null
      if (!activeId.value) { ElMessage.error('客服会话创建失败，请稍后重试'); return }
      await loadMessages()
    }
    await api.value.sendChat(activeId.value, draft.value.trim(), quoting.value?.messageId)
    draft.value = ''
    quoting.value = null
    await loadMessages(true)
  } catch (failure) { await handleError(failure) } finally { sending.value = false }
}
const RECALL_WINDOW_MS = 120000
const quoting = ref(null)
function startQuote(message) { quoting.value = message }
function canRecall(message) {
  if (message.recalled) return false
  if (!isMine(message)) return false
  if (message.msgType === 'SYSTEM') return false
  const date = chatMessageDate(message)
  return date !== null && Date.now() - date.getTime() <= RECALL_WINDOW_MS
}
async function recall(message) {
  if (recalling.value) return
  recalling.value = true
  try {
    await api.value.recallChat(activeId.value, message.messageId)
    ElMessage.success('消息已撤回')
    await loadMessages()
  } catch (failure) { await handleError(failure) } finally { recalling.value = false }
}
async function markAllRead() {  if (marking.value) return
  marking.value = true
  try {
    await Promise.all(sessions.value.filter(s => s.unread).map(s => api.value.readChatSession(s.sessionId).catch(() => null)))
    sessions.value.forEach(s => { s.unread = 0 })
    await refreshUnread()
  } finally { marking.value = false }
}
// 面板打开期间保持刷新：长连接在线时只留 60s 兜底，断开时退回 5s 轮询。
const POLL_CONNECTED_MS = 60000
const POLL_DISCONNECTED_MS = 5000
let realtimeOff = []
function pollIntervalMs() { return isRealtimeConnected() ? POLL_CONNECTED_MS : POLL_DISCONNECTED_MS }
function restartPoll() {
  clearInterval(poll)
  poll = props.modelValue ? setInterval(() => {
    if (document.visibilityState === 'visible') loadMessages()
  }, pollIntervalMs()) : null
}
watch(() => props.modelValue, open => {
  if (open) load()
  restartPoll()
}, { immediate: true })
onMounted(() => {
  realtimeOff = [
    onRealtime('connected', restartPoll),
    onRealtime('disconnected', restartPoll),
    onRealtime('reconnect', () => { if (props.modelValue) load() }),
    onRealtime('chat', frame => { if (!props.modelValue) return; if (frame?.sessionId && String(frame.sessionId) !== String(activeId.value)) load(); else loadMessages() })
  ]
})
onBeforeUnmount(() => {
  realtimeOff.forEach(off => off())
  realtimeOff = []
  clearInterval(poll)
})
</script>
<style scoped src="../../assets/styles/platform-chat.css"></style>
