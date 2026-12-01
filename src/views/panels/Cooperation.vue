<template>
  <PortalLayer v-model="visible" :inline="embedded" :page="embedded" :title="panelTitle" wide>
    <div :class="embedded ? 'cooperation-page' : 'panel-content'">
      <!-- ═══ 印章 Tab（整页模式）：与订单同链路，复用印章面板 ═══ -->
      <template v-if="tab === 'seal' && embedded">
        <SealPanel ref="sealPanelRef" embedded />
      </template>

      <!-- ═══ 询盘 Tab ═══ -->
      <template v-else-if="tab === 'inquiry'">
        <div class="filter-bar">
          <span class="role-note cost">我收到的询盘</span>
          <select v-model="inquiryStatus" class="filter-select" @change="inquiryPageNum = 1; loadInquiries()"><option value="">全部状态</option><option value="pending">待处理</option><option value="quoted">议价中</option><option value="deal">已达成</option><option value="rejected">已拒绝</option><option value="closed">已关闭</option></select>
          <input v-model="inquiryKeyword" class="filter-input" placeholder="搜索作品/询盘号" @keyup.enter="inquiryPageNum = 1; loadInquiries()">
        </div>
        <LoadState :pending="inquiryPending" :error="inquiryError" :retry="loadInquiries" />
        <div v-if="!inquiryPending && !inquiryError && !inquiries.length" class="load-state"><p>暂无询盘记录</p></div>
        <div v-for="inq in inquiries" :key="inq.inquiryId" class="order-card">
          <div class="order-cover">
            <img v-if="inq.workCover" :src="coverUrl(inq.workCover)" alt="" />
            <span v-else class="glyph">{{ (inq.workTitle || '询').slice(0, 1) }}</span>
          </div>
          <div class="order-body">
            <div class="order-top">
              <b>《{{ inq.workTitle || '作品#' + inq.workId }}》</b>
              <span class="status-tag" :class="'tag-' + inq.status">{{ inquiryStatusLabel(inq.status) }}</span>
            </div>
            <p class="order-meta">询盘号：{{ inq.inquiryNo || '#' + inq.inquiryId }} · {{ counterpartyOf(inq).role }}：{{ counterpartyOf(inq).name }}</p>
            <p class="order-meta">预算：{{ moneyFromFen(inq.budget) }} · 授权：{{ licenseLabel(inq.licenseType) }}</p>
            <p v-if="inq.intendedUse" class="order-meta">用途：{{ inq.intendedUse }}</p>
            <p v-if="inq.message" class="order-meta">留言：{{ inq.message }}</p>
            <div class="order-foot">
              <span class="cost">创建于 {{ dateText(inq.createdAt) }}</span>
              <div class="foot-actions">
                <button v-if="isSellerOf(inq) && inq.status === 'pending'" class="btn sm" @click="doAcceptInquiry(inq)">接受</button>
                <button v-if="isSellerOf(inq) && inq.status === 'pending'" class="btn sm ghost" @click="doRejectInquiry(inq)">拒绝</button>
                <button v-if="['quoted','deal'].includes(inq.status)" class="btn sm quiet" @click="openSessionForInquiry(inq)">{{ inq._hasSession ? '进入交易会话' : '创建交易会话' }}</button>
              </div>
            </div>
          </div>
        </div>
        <div v-if="inquiryTotal > PAGE_SIZE" class="pagination-bar"><button class="btn sm ghost" :disabled="inquiryPageNum <= 1" @click="inquiryPageNum--; loadInquiries()">上一页</button><span class="cost">第 {{ inquiryPageNum }} 页 / 共 {{ Math.ceil(inquiryTotal / PAGE_SIZE) }} 页</span><button class="btn sm ghost" :disabled="inquiryPageNum * PAGE_SIZE >= inquiryTotal" @click="inquiryPageNum++; loadInquiries()">下一页</button></div>
      </template>

      <!-- ═══ 会话 Tab ═══ -->
      <template v-else-if="tab === 'session'">
        <div class="session-layout">
          <div class="session-list-panel">
            <div class="session-search"><input v-model="sessionKeyword" class="filter-input session-search-input" placeholder="搜索会话/对方/消息"></div>
            <LoadState :pending="sessionListPending" :error="sessionListError" :retry="loadTradeSessions" />
            <div v-if="!sessionListPending && !sessions.length" class="load-state"><p>暂无交易会话</p></div>
            <div v-else-if="!sessionListPending && sessions.length && !filteredSessions.length" class="load-state"><p>无匹配会话</p></div>
            <div v-for="s in filteredSessions" :key="s.sessionId" class="session-item" :class="{ active: chatSessionId === s.sessionId }" @click="selectSession(s)">
              <div class="session-top"><b>《{{ s.businessName || '会话#' + s.sessionId }}》</b><span v-if="s.unread" class="unread-badge">{{ s.unread }}</span></div>
              <p class="session-peer cost">{{ s.peerName || '用户' + s.peerId }}</p>
              <p v-if="s.lastMessage" class="session-last">{{ s.lastMessage }}</p>
            </div>
          </div>
          <div class="session-chat-panel">
            <template v-if="chatSessionId">
              <div class="negotiation-bar" :class="'neg-bar-' + negTone">
                <span class="neg-amount">{{ negAmountYuan }}</span>
                <button v-if="quoteAccepted" class="btn sm quiet neg-order-btn" @click="openOrderBySession">查看订单</button>
                <span class="neg-source cost">{{ negSource }}</span>
                <button v-if="canAcceptLatest" class="btn sm" @click="doAcceptLatestQuote">接受</button>
                <span v-else-if="latestQuote && ['pending','pending_seller'].includes(latestQuote.status)" class="cost" style="font-size:12px">等待对方确认</span>
                <span v-else-if="quoteAccepted" class="neg-deal">✓ 已成交</span>
              </div>
              <div class="chat-messages" ref="chatBodyEl">
                <LoadState :pending="chatLoading" />
                <p v-if="chatError" class="cost">加载失败：{{ chatError }}</p>
                <template v-if="!chatLoading">
                  <p v-if="!chatMessages.length" class="cost" style="text-align:center">暂无消息，开始沟通吧</p>
                  <div v-for="msg in chatMessages" :key="msg.msgId || msg.messageId">
                    <div v-if="orderCardOf(msg)" class="order-sys-msg" @click="goToOrder(orderCardOf(msg).orderId)">订单已生成<span v-if="orderCardOf(msg).orderNo"> · {{ orderCardOf(msg).orderNo }}</span> · 点击查看</div>
                    <div v-else-if="isQuoteSysMsg(msg)" class="quote-sys-msg" :class="'qsys-' + parseQuoteSysMsg(msg.content).tag">{{ parseQuoteSysMsg(msg.content).label }}</div>
                    <div v-else-if="msg.recalled" class="recalled-msg">{{ Number(msg.senderId) === userId ? '你撤回了一条消息' : '对方撤回了一条消息' }}</div>
                    <div v-else class="chat-bubble" :class="Number(msg.senderId) === userId ? 'me' : 'them'">
                      <div v-if="Number(msg.senderId) !== userId" class="bubble-name cost">{{ msg.senderName || '用户' + msg.senderId }}</div>
                      <div class="bubble-body">
                        <div v-if="msg.quoteMessageId" class="bubble-quote">{{ msg.quoteRecalled ? '原消息已撤回' : (msg.quoteSender || '引用') + '：' + (msg.quoteText || '') }}</div>
                        {{ msg.content }}<time>{{ dateText(msg.createTime || msg.createdAt).slice(5) }}</time>
                      </div>
                      <div v-if="canQuote(msg) || canRecall(msg)" class="bubble-actions">
                        <button v-if="canQuote(msg)" type="button" class="quote-btn" @click="startQuote(msg)">引用</button>
                        <button v-if="canRecall(msg)" type="button" class="recall-btn" :disabled="recalling" @click="recallMessage(msg)">撤回</button>
                      </div>
                    </div>
                  </div>
                </template>
              </div>
              <TradeTemplatePanel v-model:visible="templateVisible" :session-id="chatSessionId" :inquiry-id="activeSessionInquiryId" :is-buyer="isCurrentBuyer" :license-type="currentLicenseType" @sent="onTemplateSent" />
              <div v-if="chatQuoting" class="chat-quote-bar">
                <span>引用 {{ Number(chatQuoting.senderId) === userId ? '我' : chatQuoting.senderName || '对方' }}：{{ chatQuoting.content }}</span>
                <button type="button" @click="chatQuoting = null">×</button>
              </div>
              <div class="chat-input-row">
                <button type="button" class="template-toggle-btn" :class="{ active: templateVisible }" @click="templateVisible = !templateVisible">{{ templateVisible ? '收起定型文' : '定型文' }}</button>
                <label class="quote-amount-box" :title="isCurrentBuyer ? '修改金额后可不带文字直接发送议价' : '修改金额后可不带文字直接发送报价'">
                  <span class="quote-yen">¥</span>
                  <input v-model="quoteAmountInput" class="quote-amount-input" type="number" min="0" step="0.01" :placeholder="isCurrentBuyer ? '议价金额' : '报价金额'" @keydown.enter.exact.prevent="sendFreeText">
                </label>
                <textarea v-model="chatInput" class="chat-textarea" rows="1" placeholder="输入消息" @keydown.enter.exact.prevent="sendFreeText"></textarea>
                <button type="button" class="send-btn" :disabled="chatSending || !canSendMessage" @click="sendFreeText">发送</button>
              </div>
            </template>
            <div v-else class="load-state"><p>选择一个会话开始沟通</p></div>
          </div>
        </div>
      </template>

      <!-- ═══ 合同 Tab ═══ -->
      <template v-else-if="tab === 'contract'">
        <ContractPanel ref="contractPanelRef" :user-id="userId" />
      </template>

      <!-- ═══ 订单 Tab ═══ -->
      <template v-else-if="tab === 'order'">
        <div class="filter-bar">
          <button type="button" class="btn sm quiet" :class="{ active: orderRole === 'seller' }" @click="switchOrderRole('seller')">我卖出的订单</button>
          <button type="button" class="btn sm quiet" :class="{ active: orderRole === 'buyer' }" @click="switchOrderRole('buyer')">我买到的订单</button>
          <select v-model="orderStatus" class="filter-select" @change="orderPageNum = 1; loadOrders()"><option value="">全部状态</option><option value="confirmed">待签署</option><option value="paying">付款中</option><option value="delivering">交割中</option><option value="completed">已完成</option></select>
          <input v-model="orderKeyword" class="filter-input" placeholder="搜索订单号/作品/对方" @keyup.enter="orderPageNum = 1; loadOrders()">
        </div>
        <LoadState :pending="orderPending" :error="orderError" :retry="loadOrders" />
        <div v-if="!orderPending && !orderError && !orders.length" class="load-state"><p>暂无订单</p></div>
        <div v-for="o in orders" :key="o.orderId" class="order-card" :data-focus="'order-' + o.orderId">
          <div class="order-cover">
            <img v-if="o.workCover" :src="coverUrl(o.workCover)" alt="" />
            <span v-else class="glyph">{{ (o.workTitle || '订').slice(0, 1) }}</span>
          </div>
          <div class="order-body">
            <div class="order-top">
              <b>《{{ o.workTitle || '订单#' + o.orderId }}》</b>
              <span class="status-tag" :class="'tag-' + o.status">{{ orderStatusLabel(o.status) }}</span>
            </div>
            <p class="order-meta">订单号：{{ o.orderNo || '#' + o.orderId }} · 买方：{{ o.buyerName || o.buyerId }} · 卖方：{{ o.sellerName || o.sellerId }}</p>
            <p class="order-meta">金额：{{ moneyFromFen(o.amount) }} · 授权：{{ licenseLabel(o.licenseType) }}</p>
            <p v-if="o.cancelReason" class="order-meta">取消原因：{{ o.cancelReason }}</p>
            <div class="order-progress">
              <div v-for="(step, i) in orderProgressSteps" :key="step.key" class="progress-step" :class="{ active: getProgressIndex(o) >= i, current: getProgressIndex(o) === i, terminated: getTerminal(o) && getProgressIndex(o) < i, skipped: i === 0 && !o.contractId }">
                <span class="progress-dot"></span>
                <span class="progress-label">{{ step.label }}</span>
              </div>
            </div>
            <div v-if="getTerminal(o)" class="terminal-bar">{{ getTerminalLabel(o) }}</div>
            <div class="order-foot">
              <span class="cost">创建于 {{ dateText(o.createdAt) }}</span>
              <div class="foot-actions">
                <button v-if="!isTerminalOrder(o) && o.contractId" class="btn sm quiet" @click="openOrderContract(o)">查看合同</button>
                <button v-if="isBuyerOfOrder(o) && (o.status === 'confirmed' || o.status === 'paying')" class="btn sm ghost" @click="doCancelOrder(o)">取消订单</button>
                <button v-if="isBuyerOfOrder(o) && o.status === 'paying'" class="btn sm" @click="doPayOrder(o)">付款</button>
                <button v-if="isSellerOf(o) && o.status === 'delivering' && !isDeliveryUploaded(o)" class="btn sm" @click="goOrderDelivery(o)">去交割</button>
                <button v-if="isSellerOf(o) && o.status === 'delivering' && isDeliveryUploaded(o)" class="btn quiet sm" @click="goOrderDelivery(o)">等待买家收货</button>
                <button v-if="isBuyerOfOrder(o) && o.status === 'delivering' && isDeliveryUploaded(o)" class="btn sm" @click="goOrderDelivery(o)">去确认收货</button>
                <button v-if="isBuyerOfOrder(o) && o.status === 'delivering' && !isDeliveryUploaded(o)" class="btn quiet sm" @click="goOrderDelivery(o)">查看交割</button>
              </div>
            </div>
          </div>
        </div>
        <div v-if="orderTotal > PAGE_SIZE" class="pagination-bar"><button class="btn sm ghost" :disabled="orderPageNum <= 1" @click="orderPageNum--; loadOrders()">上一页</button><span class="cost">第 {{ orderPageNum }} 页 / 共 {{ Math.ceil(orderTotal / PAGE_SIZE) }} 页</span><button class="btn sm ghost" :disabled="orderPageNum * PAGE_SIZE >= orderTotal" @click="orderPageNum++; loadOrders()">下一页</button></div>
      </template>

      <!-- 任务广场已提升为顶级页签 /demand（广场/我的任务/详情），不再在本抽屉内展示 -->
    </div>
    <PortalLayer v-model="orderContractVisible" :title="orderContractTitle" modal big>
      <div v-loading="orderContractLoading" class="preview-wrap">
        <iframe v-if="orderContractContent" class="contract-frame" :srcdoc="orderContractContent" sandbox="allow-same-origin"></iframe>
        <div v-else class="load-state"><p>{{ orderContractLoading ? '合同加载中…' : '合同内容不可用' }}</p></div>
      </div>
      <div class="contract-modal-foot">
        <button v-if="(orderContract?.status === 'completed' || orderContract?.status === 'archived') && orderContract?.signedPdfUrl" class="btn sm ghost" @click="downloadOrderContractPdf(orderContract)">下载 PDF</button>
        <button v-if="canSignOrderContract" class="btn sm" @click="orderSignVisible = true">签署合同</button>
      </div>
    </PortalLayer>
    <ContractSignDialog v-model="orderSignVisible" :contract="orderContract" :user-id="userId" @signed="reloadOrderContract" />
    <el-dialog v-model="paymentVisible" :title="paymentSandboxUnavailable ? '订单支付' : '支付宝沙箱支付'" width="360px" append-to-body>
      <div style="text-align:center">
        <p v-if="paymentSandboxUnavailable">支付宝沙箱暂不可用，可点击下方「跳过支付」继续交易流程。</p>
        <p v-else>测试支付，不会产生真实资金。请使用支付宝沙箱钱包扫码。</p>
        <img v-if="paymentQr" :src="paymentQr" alt="支付宝沙箱支付二维码" width="220" height="220" />
        <div v-if="!paymentSandboxUnavailable"><button type="button" class="btn" :disabled="paymentRefreshing" @click="refreshPaymentQr">{{ paymentRefreshing ? '生成新码中…' : '刷新二维码' }}</button></div>
        <p v-if="paymentMessage">{{ paymentMessage }}</p>
        <button v-if="!paymentSandboxUnavailable" type="button" class="btn" :disabled="paymentChecking" @click="checkSandboxPayment">{{ paymentChecking ? '查询中…' : '查询支付结果' }}</button>
        <div><button type="button" class="btn ghost" :disabled="paymentDirectBusy" @click="directPayPayment">跳过支付（测试直付）</button></div>
      </div>
    </el-dialog>
  </PortalLayer>
</template>
<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import QRCode from 'qrcode'
import PortalLayer from '../../components/PortalLayer.vue'
import LoadState from '../../components/LoadState.vue'
import SealPanel from './seal/SealPanel.vue'
import ContractPanel from '../../components/trade/ContractPanel.vue'
import ContractSignDialog from '../../components/trade/ContractSignDialog.vue'
import TradeTemplatePanel from '../../components/trade/TradeTemplatePanel.vue'
import { usePortal } from '../../utils/portal.js'
import { avatarUrl, contractHtml } from '../../utils/avatarUrl.js'
import { dateText, money, asList } from '../../utils/creator.js'
import { orderStatusLabel } from '../../utils/orderTodo.js'
import { isRealtimeConnected, onRealtime } from '../../utils/realtime-socket.js'
import { downloadProfileFile } from '../../utils/copyright.js'

const props = defineProps({ modelValue: Boolean, initialTab: String, orderSearch: { type: String, default: '' }, initialKeyword: { type: String, default: '' }, embedded: Boolean })
const emit = defineEmits(['update:modelValue'])
const { api, user, handleError, openDeliveryByOrder } = usePortal()
const visible = computed({ get: () => props.modelValue, set: v => emit('update:modelValue', v) })
const SELLER_TABS = ['inquiry', 'session', 'order', 'contract']
const tab = ref(props.initialTab || (props.embedded ? 'order' : 'inquiry'))
const panelTitle = computed(() => ({ inquiry: '询盘', session: '会话', order: '订单', contract: '合同', seal: '印章' })[tab.value] || '询盘')
const contractPanelRef = ref(null)
const sealPanelRef = ref(null)
const userId = computed(() => Number(user.value?.userId))

// ── 工具函数 ──
const moneyFromFen = fen => money(Number(fen || 0) / 100)
const licenseLabel = t => ({ exclusive: '独家授权', non_exclusive: '非独家授权', adaptation: '改编授权' })[t] || t || '未指定'
const inquiryStatusLabel = s => ({ pending: '待处理', quoted: '议价中', deal: '已达成', rejected: '已拒绝', closed: '已关闭' })[s] || s
const quoteStatusLabel = s => ({ pending: '待买方响应', pending_seller: '待卖方响应', accepted: '已接受', rejected: '已拒绝', expired: '已过期' })[s] || s
const isSellerOf = r => Number(r?.sellerId) === userId.value
const isBuyerOfOrder = o => Number(o?.buyerId) === userId.value
const isTerminalOrder = o => ['cancelled', 'refunded'].includes(o?.status)
const mediaUrl = raw => avatarUrl(raw)
// 封面历史数据绝对与相对混存，统一经 avatarUrl 归一到当前 API 前缀
const coverUrl = raw => avatarUrl(raw) || raw

/** 下载订单合同的已签署 PDF：带签名地址只用来取字节流，不当新页面打开（见 downloadProfileFile）。 */
async function downloadOrderContractPdf(contract) {
  try {
    await downloadProfileFile(contract.signedPdfUrl, `合同_${contract.contractNo || contract.contractId}.pdf`)
  } catch (e) {
    ElMessage.error(e.message || '合同下载失败')
  }
}
const counterpartyOf = r => {
  const isBuyer = Number(r?.buyerId) === userId.value
  const name = isBuyer ? (r.sellerName || '用户' + r.sellerId) : (r.buyerName || '用户' + r.buyerId)
  return { role: isBuyer ? '卖方' : '买方', name }
}

// ── 询盘 ──
const inquiries = ref([])
const inquiryPending = ref(false)
const inquiryError = ref('')
const inquiryStatus = ref('')
const inquiryKeyword = ref(props.initialKeyword || '')
const inquiryPageNum = ref(1)
const inquiryTotal = ref(0)
const PAGE_SIZE = 10

async function loadInquiries() {
  inquiryPending.value = true; inquiryError.value = ''
  try {
    const params = { role: 'seller', pageNum: inquiryPageNum.value, pageSize: PAGE_SIZE }
    if (inquiryStatus.value) params.status = inquiryStatus.value
    if (inquiryKeyword.value.trim()) params.keyword = inquiryKeyword.value.trim()
    const result = await api.value.listInquiries(params)
    inquiries.value = asList(result)
    inquiryTotal.value = result?.total || 0
    syncSessionFlags()
  } catch (e) { inquiryError.value = e.message; await handleError(e) }
  finally { inquiryPending.value = false }
}

async function doAcceptInquiry(inq) {
  try { await ElMessageBox.confirm('接受询盘后进入议价阶段，确定吗？', '确认接受', { type: 'warning' }); await api.value.acceptInquiry(inq.inquiryId); ElMessage.success('已接受询盘，进入交易会话'); inq.status = 'quoted'; await openSessionForInquiry(inq) } catch (e) { if (e !== 'cancel') await handleError(e) }
}
async function doRejectInquiry(inq) {
  try { await ElMessageBox.confirm('拒绝后询盘将关闭，确定吗？', '确认拒绝', { type: 'warning' }); await api.value.rejectInquiry(inq.inquiryId); ElMessage.success('已拒绝询盘'); inq.status = 'rejected' } catch (e) { if (e !== 'cancel') await handleError(e) }
}

async function openSessionForInquiry(inq) {
  try {
    if (!inq._hasSession) {
      const session = await api.value.createTradeChat(inq.inquiryId)
      inq._hasSession = true
      inq._sessionId = session.sessionId
      syncSessionFlags()
    }
    tab.value = 'session'
    await loadTradeSessions()
    const s = sessions.value.find(s => s.inquiryId === inq.inquiryId)
    if (s) await selectSession(s)
  } catch (e) { await handleError(e) }
}

// ── 订单跳转：接受报价动作、议价栏「查看订单」、消息流 [订单] 卡片共用 ──
async function goToOrder(orderId) {
  const id = Number(orderId)
  if (!id) return
  orderRole.value = isCurrentBuyer.value ? 'buyer' : 'seller' // 按会话身份切边，保证目标订单在列表中
  orderStatus.value = ''
  orderPageNum.value = 1
  if (tab.value !== 'order') {
    tab.value = 'order'
    await nextTick() // 等 tab watch 触发 loadOrders（同步置起 orderPending）后再轮询
  } else await loadOrders()
  for (let i = 0; i < 50 && orderPending.value; i++) await new Promise(r => setTimeout(r, 100))
  await nextTick()
  const el = document.querySelector(`[data-focus="order-${id}"]`)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.classList.add('focus-flash')
    setTimeout(() => el.classList.remove('focus-flash'), 1600)
  }
}

/** 议价栏按钮：按当前会话的询盘回查订单再跳转 */
async function openOrderBySession() {
  const inqId = activeSessionInquiryId.value
  if (!inqId) return
  try {
    const order = await api.value.getOrderByInquiry(inqId)
    if (order?.orderId) await goToOrder(order.orderId)
    else ElMessage.warning('尚未查询到关联订单')
  } catch (e) { await handleError(e) }
}

/** 解析 [订单]{json} 系统消息载荷；JSON 无效返回 null（回落为普通消息渲染） */
function orderCardOf(msg) {
  if (!msg.isSystem && msg.msgType !== 'SYSTEM') return null
  const c = msg.content || ''
  if (!c.startsWith('[订单]')) return null
  try {
    const p = JSON.parse(c.slice('[订单]'.length))
    return Number(p?.orderId) ? { orderId: Number(p.orderId), orderNo: p.orderNo || '' } : null
  } catch { return null }
}



// ── 会话列表 ──
const sessions = ref([])
const sessionListPending = ref(false)
const sessionListError = ref('')
const activeSessionInquiryId = ref(null)
// 会话列表为全量返回（无分页），搜索走客户端过滤：按会话名/对方昵称/最后一条消息模糊匹配
const sessionKeyword = ref('')
const filteredSessions = computed(() => {
  const kw = sessionKeyword.value.trim().toLowerCase()
  if (!kw) return sessions.value
  return sessions.value.filter(s =>
    String(s.businessName || '').toLowerCase().includes(kw)
    || String(s.peerName || '').toLowerCase().includes(kw)
    || String(s.lastMessage || '').toLowerCase().includes(kw))
})

async function loadTradeSessions() {
  sessionListPending.value = true; sessionListError.value = ''
  try {
    const result = await api.value.listTradeSessions()
    sessions.value = asList(result)
    syncSessionFlags()
  } catch (e) { sessionListError.value = e.message }
  finally { sessionListPending.value = false }
}

function syncSessionFlags() {
  const sessionInquiryIds = new Set(sessions.value.map(s => s.inquiryId).filter(Boolean))
  for (const inq of inquiries.value) {
    if (sessionInquiryIds.has(inq.inquiryId)) inq._hasSession = true
  }
}

async function selectSession(s) {
  stopChatPoll()
  chatSessionId.value = s.sessionId
  activeSessionInquiryId.value = s.inquiryId || null
  sessionInquiry.value = null
  // 切换会话先清空上一会话报价，避免金额输入框按旧报价预填
  latestQuote.value = null
  if (s.inquiryId) {
    try { sessionInquiry.value = await api.value.getInquiry(s.inquiryId) } catch { sessionInquiry.value = null }
  }
  await loadChatMessages()
  await loadLatestQuote()
  await nextTick()
  scrollChatBottom()
  startChatPoll()
}

// ── 交易会话聊天（报价议价在聊天中完成，对齐 APP 模式） ──
const chatSessionId = ref(null)
const chatSessionDetail = ref(null)
const chatMessages = ref([])
const chatLoading = ref(false)
const chatError = ref('')
const chatBodyEl = ref(null)
const latestQuote = ref(null)
// 当前会话关联的询盘：用于定型文角色过滤、授权类型与金额兜底（会话列表不携带询盘明细）
const sessionInquiry = ref(null)
const templateVisible = ref(true)
const chatInput = ref('')
const chatSending = ref(false)
let chatPollTimer = null
let lastMsgId = 0

const negAmountYuan = computed(() => {
  if (latestQuote.value) return moneyFromFen(latestQuote.value.price)
  const inq = sessionInquiry.value || inquiries.value.find(i => i.inquiryId === activeSessionInquiryId.value)
  return moneyFromFen(inq?.budget || 0)
})
const isCurrentBuyer = computed(() => Number(sessionInquiry.value?.buyerId) === userId.value)
const currentLicenseType = computed(() => sessionInquiry.value?.licenseType || latestQuote.value?.licenseType || null) // 无版权询盘不带授权类型：不再默认 exclusive，避免报价注入脏数据
const negSource = computed(() => {
  if (!latestQuote.value) return '预算金额'
  return latestQuote.value.quoterRole === 'seller' ? '卖方报价' : '买方议价'
})
const latestQuoteFromOther = computed(() => {
  if (!latestQuote.value) return false
  const isMine = Number(latestQuote.value.quoterId) === userId.value
  return !isMine && (latestQuote.value.status === 'pending' || latestQuote.value.status === 'pending_seller')
})
const canAcceptLatest = computed(() => latestQuoteFromOther.value)
// 报价已被接受：议价栏对齐 APP 成交态（金额变绿 + 已成交徽标）
const quoteAccepted = computed(() => latestQuote.value?.status === 'accepted')
// 议价栏色调跟随最新报价：与聊天记录报价/议价气泡四态同色
const negTone = computed(() => {
  const q = latestQuote.value
  if (!q) return 'budget'
  if (q.status === 'accepted') return 'accepted'
  if (q.status === 'rejected') return 'rejected'
  return q.quoterRole === 'seller' ? 'seller' : 'buyer'
})

// ── 金额直发（对齐 APP：有文字，或金额与顶部价格不同即可发送；仅金额变化时单独发起报价/议价） ──
const quoteAmountInput = ref('')
const quoteBaselineFen = computed(() => {
  if (latestQuote.value) return Number(latestQuote.value.price) || 0
  const inq = sessionInquiry.value || inquiries.value.find(i => i.inquiryId === activeSessionInquiryId.value)
  return inq?.budget == null ? null : Number(inq.budget)
})
const quoteAmountFen = computed(() => {
  const raw = String(quoteAmountInput.value || '').trim()
  if (!raw) return null
  const yuan = parseFloat(raw)
  if (isNaN(yuan) || yuan <= 0) return null
  return Math.round(yuan * 100)
})
const quoteChanged = computed(() => {
  if (quoteAccepted.value) return false
  const fen = quoteAmountFen.value
  if (fen == null) return false
  const base = quoteBaselineFen.value
  return base == null || fen !== Number(base)
})
const canSendMessage = computed(() => !chatSending.value && (!!chatInput.value.trim() || quoteChanged.value))
const fenToInputText = fen => (fen == null ? '' : String(Number(fen) / 100))
// 会话切换或最新报价刷新时，金额框回填最新基准（用户正在输入时不会被轮询覆盖）
watch([chatSessionId, () => latestQuote.value?.quoteId, () => sessionInquiry.value?.inquiryId], () => {
  quoteAmountInput.value = fenToInputText(quoteBaselineFen.value)
  chatQuoting.value = null
})

function isQuoteSysMsg(msg) {
  if (!msg.isSystem && msg.msgType !== 'SYSTEM') return false
  const c = msg.content || ''
  return c.startsWith('[报价]') || c.startsWith('[议价]') || c.startsWith('[接受]') || c.startsWith('[拒绝]')
}
// 引用入口：任意未撤回的普通消息（含对方）可引用；SYSTEM/报价卡片除外
const chatQuoting = ref(null)
function canQuote(msg) {
  if (msg.recalled) return false
  return !msg.isSystem && msg.msgType !== 'SYSTEM'
}
function startQuote(msg) { chatQuoting.value = msg }
// 撤回入口：仅本人 2 分钟内发送的普通文本（SYSTEM/报价卡片不可撤回）
const RECALL_WINDOW_MS = 120000
const recalling = ref(false)
function canRecall(msg) {
  if (msg.recalled || Number(msg.senderId) !== userId.value) return false
  if (msg.isSystem || msg.msgType === 'SYSTEM') return false
  const time = new Date(String(msg.createTime || msg.createdAt || '').replace('T', ' ').replace(/-/g, '/')).getTime()
  return !Number.isNaN(time) && Date.now() - time <= RECALL_WINDOW_MS
}
async function recallMessage(msg) {
  if (recalling.value) return
  recalling.value = true
  try {
    await api.value.recallChat(chatSessionId.value, msg.messageId)
    ElMessage.success('消息已撤回')
    await loadChatMessages()
  } catch (e) { await handleError(e) } finally { recalling.value = false }
}
function parseQuoteSysMsg(content) {
  const bracketEnd = content.indexOf(']')
  if (bracketEnd < 0) return { tag: 'default', label: content }
  const tag = content.substring(1, bracketEnd)
  const detail = content.substring(bracketEnd + 1).trim()
  return { tag, label: `[${tag}] ${detail}` }
}

async function loadSessionDetail() {
  if (!chatSessionId.value) return
  try { chatSessionDetail.value = await api.value.getSessionDetail(chatSessionId.value) } catch { chatSessionDetail.value = null }
}
async function loadChatMessages() {
  if (!chatSessionId.value) return
  chatLoading.value = true; chatError.value = ''
  try {
    const msgs = await api.value.listChat(chatSessionId.value)
    chatMessages.value = msgs
    lastMsgId = msgs.length ? Math.max(...msgs.map(m => m.messageId || m.msgId || 0)) : 0
  } catch (e) { chatError.value = e.message }
  finally { chatLoading.value = false }
}
/** 增量拉取新消息（仅追加，不替换旧消息，避免闪烁） */
async function pollNewMessages() {
  if (!chatSessionId.value) return
  try {
    const msgs = await api.value.listChat(chatSessionId.value)
    const newMsgs = msgs.filter(m => (m.messageId || m.msgId || 0) > lastMsgId)
    if (newMsgs.length) {
      chatMessages.value.push(...newMsgs)
      lastMsgId = Math.max(...msgs.map(m => m.messageId || m.msgId || 0))
      // 仅当用户已在底部时才自动滚动，不打断用户翻看历史
      const el = chatBodyEl.value
      const atBottom = el ? (el.scrollHeight - el.scrollTop - el.clientHeight < 60) : true
      if (atBottom) await nextTick(), scrollChatBottom()
    }
  } catch { /* 轮询失败静默忽略 */ }
}
async function loadLatestQuote() {
  const inqId = activeSessionInquiryId.value
  if (!inqId) return
  try { latestQuote.value = await api.value.getLatestQuote(inqId) } catch { latestQuote.value = null }
}
function scrollChatBottom() {
  const el = chatBodyEl.value
  if (el) el.scrollTop = el.scrollHeight
}
// 长连接在线时增量轮询只作兜底（60s）；连接不可用时退回 5s，保证行为不依赖单条链路。
const CHAT_POLL_CONNECTED_MS = 60000
const CHAT_POLL_DISCONNECTED_MS = 5000
function startChatPoll() {
  stopChatPoll()
  const delay = isRealtimeConnected() ? CHAT_POLL_CONNECTED_MS : CHAT_POLL_DISCONNECTED_MS
  chatPollTimer = setInterval(() => { if (chatSessionId.value && tab.value === 'session') pollNewMessages() }, delay)
}
function stopChatPoll() {
  if (chatPollTimer) { clearInterval(chatPollTimer); chatPollTimer = null }
}

/** 定型文已发出：追加消息并刷新最新报价。 */
async function onTemplateSent(msg) {
  if (msg) {
    chatMessages.value.push(msg)
    const id = msg.messageId || msg.msgId
    if (id > lastMsgId) lastMsgId = id
  }
  await loadLatestQuote()
  await nextTick()
  scrollChatBottom()
}

/** 自由发送：有文字直接发；金额变化时先同步报价/议价，仅金额变化也可单独发送。 */
async function sendFreeText() {
  if (chatSending.value || !chatSessionId.value) return
  const content = chatInput.value.trim()
  const changed = quoteChanged.value
  if (!content && !changed) {
    ElMessage.warning('请输入消息内容，或修改金额后发送' + (isCurrentBuyer.value ? '议价' : '报价'))
    return
  }
  chatSending.value = true
  try {
    // 金额变化时先发起报价/议价；此时即使没有文字，也单独完成一次报价/议价
    if (changed) {
      const inquiryId = Number(activeSessionInquiryId.value) || 0
      if (!inquiryId) throw new Error('当前会话缺少询盘信息，无法发起' + (isCurrentBuyer.value ? '议价' : '报价'))
      const body = { inquiryId, price: quoteAmountFen.value, licenseType: currentLicenseType.value || null }
      // 买方议价、卖方报价，与 APP 双角色口径一致
      if (isCurrentBuyer.value) await api.value.counterOffer(body)
      else await api.value.createQuote(body)
      await loadLatestQuote()
      // 报价接口会生成 [报价]/[议价] 系统消息卡片，刷新列表
      await loadChatMessages()
      await nextTick()
      scrollChatBottom()
      quoteAmountInput.value = fenToInputText(quoteBaselineFen.value)
    }
    if (content) {
      const msg = await api.value.sendChat(chatSessionId.value, content, chatQuoting.value?.messageId)
      if (!msg) throw new Error('发送响应不完整，请刷新会话确认')
      chatInput.value = ''
      chatQuoting.value = null
      await onTemplateSent(msg)
    } else {
      ElMessage.success(isCurrentBuyer.value ? '议价已发送' : '报价已发送')
    }
  } catch (e) {
    ElMessage.error('发送失败：' + (e?.message || e))
  } finally {
    chatSending.value = false
  }
}

async function doAcceptLatestQuote() {
  if (!latestQuote.value) return
  try {
    await ElMessageBox.confirm('接受报价后将直接生成授权订单，确定吗？', '确认接受报价', { type: 'warning' })
    const r = await api.value.acceptQuote(latestQuote.value.quoteId)
    ElMessage.success('已接受报价' + (r?.orderId ? '，订单已生成' : ''))
    await loadLatestQuote()
    await loadChatMessages()
    await loadInquiries()
    if (r?.orderId) await goToOrder(r.orderId)
  } catch (e) { if (e !== 'cancel') await handleError(e) }
}

// ── 订单 ──
const orders = ref([])
const orderPending = ref(false)
const orderError = ref('')
const orderStatus = ref('')
const orderKeyword = ref(props.initialKeyword || '')
const orderPageNum = ref(1)
const orderTotal = ref(0)
const orderRole = ref('seller')

function switchOrderRole(role) {
  if (orderRole.value === role) return
  orderRole.value = role
  orderPageNum.value = 1
  loadOrders()
}

/** 交割单是否已提交材料（待确认 / 已完成），用于交割中订单按钮文案。 */
const isDeliveryUploaded = o => ['pending_confirm', 'completed'].includes(o?.deliveryStatus)

async function attachDeliveryStatus(rows) {
  const delivering = rows.filter(o => o?.status === 'delivering' && o?.orderId)
  if (!delivering.length) return rows
  await Promise.all(delivering.map(async o => {
    try {
      const delivery = await api.value.getDeliveryByOrder(o.orderId)
      o.deliveryStatus = delivery?.status || ''
    } catch {
      o.deliveryStatus = ''
    }
  }))
  return rows
}

async function loadOrders() {
  orderPending.value = true; orderError.value = ''
  try {
    const params = { role: orderRole.value, pageNum: orderPageNum.value, pageSize: PAGE_SIZE }
    if (orderStatus.value) params.status = orderStatus.value
    if (orderKeyword.value.trim()) params.keyword = orderKeyword.value.trim()
    const result = await api.value.listOrders(params)
    const rows = asList(result)
    await attachDeliveryStatus(rows)
    orders.value = rows
    orderTotal.value = result?.total || 0
  } catch (e) { orderError.value = e.message; await handleError(e) }
  finally { orderPending.value = false }
}

const paymentVisible = ref(false)
const paymentQr = ref('')
const paymentOrder = ref(null)
const paymentChecking = ref(false)
const paymentRefreshing = ref(false)
const paymentDirectBusy = ref(false)
const paymentSandboxUnavailable = ref(false)
const paymentMessage = ref('')

/** 支付宝沙箱：取二维码扫码支付，再由服务端向支付宝查单确认（与 App / 企业端一致）。
 *  refresh=true 时服务端换新商户单号重出收款码，用于旧码失效后换码，且不再重复弹付款提醒。 */
async function doPayOrder(o, { refresh = false } = {}) {
  if (!refresh) {
    // 付款前置提醒：与 APP 端口径一致，交易付款后不支持退款
    try { await ElMessageBox.confirm('请注意：本订单付款成功后不支持退款，请与卖方确认交易内容无误后再谨慎决定是否付款。', '付款确认', { type: 'warning', confirmButtonText: '确认付款', cancelButtonText: '再想想' }) } catch { return }
  }
  paymentOrder.value = o
  paymentQr.value = ''
  paymentSandboxUnavailable.value = false
  paymentMessage.value = '正在发起支付…'
  paymentVisible.value = true
  try {
    const result = await api.value.payOrder(o.orderId, refresh)
    if (result?.paid) {
      // 旧收款码其实已被扫付，服务端已就地结算，这里按成功收尾
      paymentVisible.value = false
      ElMessage.success('沙箱支付此前已确认，订单进入交割')
      await loadOrders()
      return
    }
    if (!result?.sandbox || !result.qrCode) throw new Error('获取沙箱支付二维码失败')
    paymentQr.value = await QRCode.toDataURL(result.qrCode, { width: 220, margin: 2 })
    paymentMessage.value = ''
  } catch (e) {
    const message = e?.message || '发起支付失败'
    if (/沙箱.*(未配置|尚未配置|不可用|失败)/.test(message)) {
      paymentSandboxUnavailable.value = true
      paymentQr.value = ''
      paymentMessage.value = '支付宝沙箱暂不可用，请点击「跳过支付（测试直付）」继续。'
      return
    }
    paymentVisible.value = false
    await handleError(e)
  }
}

async function refreshPaymentQr() {
  if (paymentRefreshing.value || !paymentOrder.value) return
  paymentRefreshing.value = true
  paymentMessage.value = '正在生成新的收款码…'
  try { await doPayOrder(paymentOrder.value, { refresh: true }) } finally { paymentRefreshing.value = false }
}

// 沙箱收款码有有效期，弹窗停留超过 5 分钟自动换一张新码（与 APP 同口径）
let paymentRotateTimer = null
watch([paymentVisible, paymentSandboxUnavailable], ([visible, unavailable]) => {
  if (paymentRotateTimer) { clearInterval(paymentRotateTimer); paymentRotateTimer = null }
  if (visible && !unavailable) paymentRotateTimer = setInterval(() => { refreshPaymentQr() }, 5 * 60 * 1000)
})

async function checkSandboxPayment() {
  if (paymentChecking.value || !paymentOrder.value) return
  paymentChecking.value = true
  try {
    const result = await api.value.confirmSandboxPayment(paymentOrder.value.orderId)
    if (result?.paid) { paymentVisible.value = false; ElMessage.success('沙箱支付已确认，订单进入交割'); await loadOrders() }
    else if (result?.closed) { await refreshPaymentQr() }
    else paymentMessage.value = '尚未查询到支付成功，请完成支付后重试'
  } catch (e) { paymentMessage.value = e.message || '查询失败，请稍后重试' }
  finally { paymentChecking.value = false }
}

// 测试直付：沙箱不可用时跳过支付宝，订单直接按已付款进入交割（与版权零元直付同性质）
async function directPayPayment() {
  if (paymentDirectBusy.value || !paymentOrder.value) return
  try { await ElMessageBox.confirm('测试直付：跳过支付宝沙箱，本订单将直接按已付款进入交割，视同付款完成且不可撤销。', '跳过支付', { type: 'warning', confirmButtonText: '确认直付', cancelButtonText: '再想想' }) } catch { return }
  paymentDirectBusy.value = true
  try {
    await api.value.directPayOrder(paymentOrder.value.orderId)
    paymentVisible.value = false
    ElMessage.success('已按测试直付完成付款，订单进入交割')
    await loadOrders()
  } catch (e) { ElMessage.error(e.message || '直付失败，请稍后重试') }
  finally { paymentDirectBusy.value = false }
}

/** 交割中：与 App 一致，进入交割详情（卖方上传 / 买方确认），不再直接调 completeOrder。 */
async function goOrderDelivery(o) {
  if (!o?.orderId || typeof openDeliveryByOrder !== 'function') {
    ElMessage.warning('暂时无法打开交割详情')
    return
  }
  try {
    await openDeliveryByOrder(o.orderId)
  } catch (e) {
    await handleError(e)
  }
}

// 取消订单：仅买方可发起，付款前（confirmed 或未付款 paying）有效；卖方付款后与卖方本人都不可取消
async function doCancelOrder(o) {
  let reason = ''
  try {
    const res = await ElMessageBox.prompt('确定取消该订单吗？付款前可取消；买方一旦付款即不可取消且不支持退款。可填写取消原因（选填）。', '取消订单', { type: 'warning', inputPlaceholder: '取消原因（选填）', confirmButtonText: '确定取消', cancelButtonText: '再想想', inputValidator: v => (v && v.length > 200) ? '原因不超过200字' : true })
    reason = (res?.value || '').trim()
  } catch { return } // 用户关闭/取消
  try { await api.value.cancelOrder(o.orderId, reason); ElMessage.success('订单已取消'); await loadOrders() } catch (e) { await handleError(e) }
}

// ── 订单关联合同：预览 / 签署 / PDF ──
const orderContractVisible = ref(false)
const orderContractLoading = ref(false)
const orderContract = ref(null)
const orderContractContent = ref('')
const orderContractTitle = ref('合同预览')
const orderSignVisible = ref(false)
const canSignOrderContract = computed(() => {
  const c = orderContract.value
  if (!c || !['pending', 'partial_signed'].includes(c.status)) return false
  const mine = isBuyerOfOrder(c) ? c.buyerSignStatus : c.sellerSignStatus
  return Number(mine) !== 1
})

async function openOrderContract(o) {
  orderContractTitle.value = `合同预览 · ${o.workTitle || '订单#' + o.orderId}`
  orderContract.value = null
  orderContractContent.value = ''
  orderContractVisible.value = true
  await fetchOrderContract(o.orderId)
}

async function fetchOrderContract(orderId) {
  orderContractLoading.value = true
  try {
    const detail = await api.value.getContractByOrder(orderId)
    orderContract.value = detail
    orderContractContent.value = contractHtml(detail?.content)
  } catch (e) {
    await handleError(e)
  } finally {
    orderContractLoading.value = false
  }
}

/** 签署完成后刷新合同正文与订单列表。 */
async function reloadOrderContract() {
  if (orderContract.value?.orderId) await fetchOrderContract(orderContract.value.orderId)
  await loadOrders()
}

const orderProgressSteps = [{ key: 'confirmed', label: '待签署' }, { key: 'paying', label: '付款中' }, { key: 'delivering', label: '交割中' }, { key: 'completed', label: '已完成' }]
function getProgressIndex(o) {
  if (!o?.status) return -1
  return orderProgressSteps.findIndex(st => st.key === o.status)
}
function getTerminal(o) { return ['cancelled', 'refunded'].includes(o?.status) }
function getTerminalLabel(o) {
  if (o.status === 'cancelled') return '订单已取消' + (o.cancelReason ? '：' + o.cancelReason : '')
  if (o.status === 'refunded') return '订单已退款'
  return ''
}

// ── Tab 切换自动加载 ──
let inquirySearchTimer = null
watch(inquiryKeyword, () => { clearTimeout(inquirySearchTimer); inquirySearchTimer = setTimeout(() => { inquiryPageNum.value = 1; loadInquiries() }, 300) })
let orderSearchTimer = null
watch(orderKeyword, () => { clearTimeout(orderSearchTimer); orderSearchTimer = setTimeout(() => { orderPageNum.value = 1; loadOrders() }, 300) })
watch(tab, v => {
  // 定型文是会话唯一发送入口：进入会话默认展开，离开会话收起
  templateVisible.value = v === 'session'
  if (v === 'inquiry') loadInquiries()
  else if (v === 'session') loadTradeSessions()
  else if (v === 'contract') nextTick(() => contractPanelRef.value?.refresh())
  else if (v === 'order') loadOrders()
})
// 整页模式没有抽屉/弹窗的开关，initialTab 变化即切换模块 Tab。
watch(() => props.initialTab, v => { if (v && (!props.embedded || SELLER_TABS.includes(v))) tab.value = v })
function applyOrderSearch(value) {
  if (value) { orderStatus.value = ''; orderPageNum.value = 1 }
  orderKeyword.value = value
}
watch(() => props.orderSearch, applyOrderSearch)
watch(() => props.modelValue, v => { if (v) { tab.value = props.initialTab || 'inquiry'; applyOrderSearch(props.orderSearch) } })
let realtimeOff = []
onMounted(() => {
  applyOrderSearch(props.orderSearch)
  if (tab.value === 'session') { templateVisible.value = true; loadTradeSessions() }
  else if (tab.value === 'order') loadOrders()
  else if (tab.value === 'inquiry') loadInquiries()
  realtimeOff = [
    onRealtime('connected', startChatPoll),
    onRealtime('disconnected', startChatPoll),
    onRealtime('chat', frame => {
      if (tab.value !== 'session' || !chatSessionId.value) return
      if (String(frame?.sessionId || '') === String(chatSessionId.value)) pollNewMessages()
      else loadTradeSessions()
    })
  ]
})
onUnmounted(() => { realtimeOff.forEach(off => off()); realtimeOff = []; stopChatPoll(); if (paymentRotateTimer) clearInterval(paymentRotateTimer) })
defineExpose({ openSealById: sealId => sealPanelRef.value?.openById?.(sealId) })
</script>
<style scoped>
/* ── 询盘手风琴 ── */
.inquiry-card { border: 1px solid var(--rule); border-radius: 6px; margin-bottom: 8px; overflow: hidden; transition: box-shadow .15s }
.inquiry-card:hover { box-shadow: 0 1px 4px rgb(23 30 38 / 6%) }
.inquiry-card.expanded { border-color: var(--indigo) }
.inquiry-header { display: flex; align-items: center; gap: 8px; padding: 10px 12px; cursor: pointer; transition: background .12s }
.inquiry-header:hover { background: var(--paper-3) }
.expand-icon { font-size: 12px; color: var(--ink-3); width: 14px; flex-shrink: 0 }
.inq-title { display: flex; align-items: center; gap: 6px; flex-shrink: 0 }
.inq-summary { flex: 1; font-size: 13px; color: var(--ink-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.inquiry-body { padding: 12px 16px; border-top: 1px solid var(--rule); background: var(--paper-3) }

/* ── 会话列表 ── */
.session-layout { display: flex; gap: 0; flex: 1; min-height: 0; height: auto; border: 1px solid var(--rule); border-radius: 6px; overflow: hidden }
.session-list-panel { width: 220px; flex-shrink: 0; border-right: 1px solid var(--rule); overflow-y: auto; background: var(--paper-3) }
.session-search { position: sticky; top: 0; z-index: 1; padding: 8px; background: var(--paper-3); border-bottom: 1px solid var(--rule) }
.session-search-input { width: 100%; box-sizing: border-box }
.session-item { padding: 10px 12px; cursor: pointer; border-bottom: 1px solid var(--paper-3); transition: background .12s }
.session-item:hover { background: var(--paper-3) }
.session-item.active { background: var(--indigo-wash); border-left: 3px solid var(--indigo) }
.session-top { display: flex; align-items: center; justify-content: space-between; gap: 4px }
.session-top b { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.unread-badge { background: var(--cinnabar); color: #fff; font-size: 10px; padding: 1px 5px; border-radius: 8px; min-width: 16px; text-align: center }
.session-peer { font-size: 12px; margin: 2px 0 }
.session-last { font-size: 12px; color: var(--ink-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin: 2px 0 0 }
.session-chat-panel { flex: 1; display: flex; flex-direction: column; padding: 0; overflow: hidden }
.session-chat-panel .chat-messages { flex: 1; margin: 0; border: none; border-radius: 0; height: auto }
.session-chat-panel .chat-input-row { margin: 0; padding: 8px; border-top: 1px solid var(--rule) }

/* ── 原有样式 ── */
.msg { cursor: pointer; transition: background .15s }
.msg:hover { background: var(--paper-3) }
.msg.active { background: var(--indigo-wash); border-left: 3px solid var(--indigo) }

/* ── 订单平铺卡片：左封面右信息，常态展示全部内容 ── */
.order-card { display: flex; gap: 12px; border: 1px solid var(--rule); border-radius: 6px; padding: 12px; margin-bottom: 10px; background: #fff; transition: box-shadow .15s }
.order-card:hover { box-shadow: 0 1px 4px rgb(23 30 38 / 6%) }
.order-cover { width: 108px; height: 146px; flex-shrink: 0; align-self: flex-start; border-radius: 4px; overflow: hidden; background: linear-gradient(160deg, #e8eef3 0%, #dbe5ed 100%); display: grid; place-items: center; border: 1px solid var(--rule) }
.order-cover img { width: 100%; height: 100%; object-fit: cover }
.order-cover .glyph { font-size: 32px; color: rgb(23 30 38 / .18); font-weight: 600 }
.order-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px }
.order-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap }
.order-top b { font-size: 14px }
.order-meta { font-size: 12.5px; color: var(--ink-2); margin: 0 }
.order-body .order-progress { margin: 8px 0 0 }
.order-foot { display: flex; align-items: center; justify-content: space-between; margin-top: auto; padding-top: 6px; gap: 8px }
.order-foot .cost { font-size: 12px; color: var(--ink-3) }
.foot-actions { display: flex; gap: 8px; align-items: center }
.foot-actions a { text-decoration: none }

/* ── 订单合同预览弹窗 ── */
.preview-wrap { min-height: 200px }
.contract-frame { width: 100%; height: min(64vh, 680px); border: 0; display: block; background: #fff }
.contract-modal-foot { display: flex; justify-content: flex-end; gap: 8px; padding-top: 10px }
.contract-modal-foot a { text-decoration: none }

.order-progress { display: flex; align-items: center; gap: 0; margin: 16px 0 8px; padding: 0 4px }
.progress-step { display: flex; flex-direction: column; align-items: center; flex: 1; position: relative }
.progress-step:not(:last-child)::after { content: ''; position: absolute; top: 7px; left: 50%; width: 100%; height: 2px; background: var(--rule); z-index: 0 }
.progress-step.active:not(:last-child)::after { background: var(--indigo) }
.progress-dot { width: 14px; height: 14px; border-radius: 50%; background: var(--rule); border: 2px solid #fff; z-index: 1; transition: background .2s }
.progress-step.active .progress-dot { background: var(--indigo) }
/* 无版权单未签合同：「待签署」步整体置灰，不被后续状态点亮 */
.progress-step.skipped .progress-dot, .progress-step.skipped.active .progress-dot { background: var(--rule) }
.progress-step.skipped .progress-label, .progress-step.skipped.active .progress-label { color: var(--ink-3); font-weight: 400 }
.progress-step.skipped:not(:last-child)::after { background: var(--rule) }
.progress-step.current .progress-dot { background: var(--cinnabar); box-shadow: 0 0 0 3px var(--cinnabar-w) }
.progress-label { font-size: 12px; color: var(--ink-3); margin-top: 4px }
.progress-step.active .progress-label { color: var(--indigo); font-weight: 500 }

.filter-bar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; flex-wrap: wrap }
.filter-bar .btn.active { border-color: var(--indigo); color: var(--indigo); background: rgb(36 78 107 / .08) }
.role-note { font-size: 13px; color: var(--ink); font-weight: 500 }
.filter-select { padding: 4px 8px; border: 1px solid var(--rule-2); border-radius: 4px; font-size: 13px; background: #fff }
.filter-input { padding: 4px 8px; border: 1px solid var(--rule-2); border-radius: 4px; font-size: 13px; background: #fff; width: 140px }
.pagination-bar { display: flex; gap: 8px; align-items: center; justify-content: center; padding: 8px 0; margin-top: 4px }

.detail-info { margin-bottom: 16px }
.detail-info p { margin: 4px 0; font-size: 14px; line-height: 1.6 }
.action-bar { display: flex; gap: 8px; margin: 12px 0; flex-wrap: wrap }
.section-title { font-size: 14px; font-weight: 600; margin: 16px 0 8px; color: var(--ink) }

.terminal-bar { background: var(--cinnabar-w); color: var(--cinnabar); border-radius: 4px; padding: 8px 12px; font-size: 13px; margin-top: 8px }
.progress-step.terminated .progress-dot { background: var(--rule) }
.progress-step.terminated .progress-label { color: var(--ink-3); text-decoration: line-through }
.negotiation-bar { display: flex; align-items: center; gap: 10px; padding: 8px 12px; background: var(--bamboo-w); border-radius: 6px; margin: 8px 0 }
.neg-amount { font-size: 18px; font-weight: 700; color: var(--ink) }
.neg-source { flex: 1 }
/* 议价栏色调与报价气泡四态同色：卖方报价蓝 / 买方议价橙 / 成交绿 / 拒绝红，无报价（预算）灰 */
.neg-bar-seller { background: var(--indigo-wash) }
.neg-bar-seller .neg-amount, .neg-bar-seller .neg-source { color: var(--indigo) }
.neg-bar-buyer { background: var(--ochre-w) }
.neg-bar-buyer .neg-amount, .neg-bar-buyer .neg-source { color: var(--ochre) }
.neg-bar-accepted { background: var(--bamboo-w); box-shadow: 0 0 0 1px #b5cddc inset }
.neg-bar-accepted .neg-amount { color: var(--bamboo) }
.neg-bar-rejected { background: var(--cinnabar-w) }
.neg-bar-rejected .neg-amount, .neg-bar-rejected .neg-source { color: var(--cinnabar) }
.neg-deal { font-size: 12px; font-weight: 500; color: var(--bamboo) }
.chat-messages { overflow-y: auto; border: 1px solid var(--rule); border-radius: 6px; padding: 12px; margin: 8px 0; background: var(--paper-3); flex: 1 }
.chat-bubble { display: flex; flex-direction: column; margin-bottom: 10px; max-width: 75% }
.chat-bubble.me { margin-left: auto; align-items: flex-end }
.chat-bubble.them { margin-right: auto; align-items: flex-start }
.bubble-name { font-size: 11px; color: var(--ink-3); margin-bottom: 2px }
.bubble-body { display: inline-block; padding: 8px 12px; border-radius: 10px; font-size: 13px; line-height: 1.5; word-break: break-word }
.chat-bubble.me .bubble-body { background: var(--indigo); color: #fff; border-bottom-right-radius: 2px }
.chat-bubble.them .bubble-body { background: #fff; color: var(--ink); border: 1px solid var(--rule); border-bottom-left-radius: 2px }
.bubble-body time { display: block; font-size: 10px; opacity: .5; margin-top: 4px }
.chat-bubble.me .bubble-body time { color: rgb(255 255 255 / .7) }
.quote-sys-msg { text-align: center; padding: 6px 16px; margin: 6px auto; border-radius: 10px; font-size: 12px; max-width: 80%; line-height: 1.5 }
/* 成交订单系统消息卡片：与报价气泡同款居中样式，可点击跳订单 */
.order-sys-msg { text-align: center; cursor: pointer; padding: 6px 16px; margin: 6px auto; border-radius: 10px; font-size: 12px; max-width: 80%; line-height: 1.5; background: var(--bamboo-w); border: 1px solid #b5cddc; color: var(--bamboo) }
.order-sys-msg:hover { box-shadow: 0 1px 4px rgb(40 92 126 / .3) }
.neg-order-btn { flex: none }
.order-card.focus-flash { animation: order-focus 1.6s ease }
@keyframes order-focus { 0%, 60% { border-color: var(--bamboo); box-shadow: 0 0 0 2px rgb(40 92 126 / .4) } 100% { box-shadow: none } }
.recalled-msg { text-align: center; margin: 6px auto; font-size: 11px; color: var(--ink-3) }
.chat-bubble .bubble-actions { display: none; flex-direction: row; justify-content: flex-end; gap: 4px; margin-top: 2px }
.chat-bubble:hover .bubble-actions { display: flex }
.chat-bubble .quote-btn, .chat-bubble .recall-btn { border: 1px solid var(--rule); background: #fff; color: var(--ink-3); border-radius: 2px; font-size: 11px; padding: 1px 8px; cursor: pointer }
.chat-bubble .quote-btn:hover, .chat-bubble .recall-btn:hover { color: var(--indigo); border-color: var(--indigo) }
.bubble-quote { border-left: 2px solid var(--el-text-color-placeholder); background: var(--paper-3); border-radius: 2px; padding: 2px 8px; margin: 2px 0 4px; font-size: 11px; color: var(--ink-3); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.chat-bubble.me .bubble-quote { border-left-color: rgb(255 255 255 / .7); background: rgb(255 255 255 / .15); color: rgb(255 255 255 / .85) }
.chat-quote-bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 4px 8px 0; padding: 4px 10px; border-left: 2px solid var(--indigo); background: var(--paper-3); border-radius: 2px; font-size: 12px; color: var(--ink-2) }
.chat-quote-bar span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.chat-quote-bar button { border: 0; background: transparent; color: var(--ink-3); font-size: 14px; line-height: 1; cursor: pointer }
.chat-quote-bar button:hover { color: var(--cinnabar) }
.qsys-报价 { background: var(--ochre-w); color: var(--ochre) }
.qsys-议价 { background: var(--ochre-w); color: var(--ochre) }
.qsys-接受 { background: var(--bamboo-w); color: var(--bamboo) }
.qsys-拒绝 { background: var(--cinnabar-w); color: var(--cinnabar) }
.quote-input-card { display: flex; align-items: center; justify-content: center; gap: 4px; padding: 8px 12px; background: #fff; border: 1px solid var(--rule); border-radius: 6px; margin: 8px 0 }
.yen-sign { font-size: 16px; font-weight: 600; color: var(--ink-2) }
.amount-input { border: none; text-align: center; font-size: 16px; font-weight: 600; width: 120px; outline: none; background: transparent }
.amount-input::placeholder { color: var(--ink-3) }

/* ── 全局细滚动条 ── */
::-webkit-scrollbar { width: 4px; height: 4px }
::-webkit-scrollbar-track { background: transparent }
::-webkit-scrollbar-thumb { background: var(--rule-2); border-radius: 2px }
::-webkit-scrollbar-thumb:hover { background: var(--rule-2) }
.chat-input-row { display: flex; gap: 8px; align-items: center; margin-top: 4px }
/* 左下角圆角"定型文"开关按钮 + 自由文本输入 + 圆角发送按钮 */
.template-toggle-btn { flex: none; align-self: flex-end; min-width: 84px; height: 38px; padding: 0 16px; border: 1px solid var(--rule-2); border-radius: 999px; background: #fff; color: var(--ink-2); font-size: 13px; cursor: pointer; transition: border-color .15s, color .15s, background .15s; user-select: none }
.template-toggle-btn:hover { border-color: var(--ink-3) }
.template-toggle-btn.active { border-color: var(--indigo); color: var(--indigo); background: rgb(36 78 107 / .08) }
.chat-textarea { flex: 1; min-height: 38px; max-height: 120px; padding: 8px 12px; border: 1px solid var(--rule-2); border-radius: 8px; font-size: 13px; font-family: inherit; line-height: 1.5; resize: none; outline: none; transition: border-color .15s, box-shadow .15s }
.chat-textarea:focus { border-color: var(--indigo); box-shadow: 0 0 0 2px rgb(36 78 107 / .12) }
.send-btn { flex: none; align-self: flex-end; height: 38px; padding: 0 18px; border: none; border-radius: 999px; background: var(--indigo); color: #fff; font-size: 13px; cursor: pointer; transition: background .15s, opacity .15s }
.send-btn:hover { background: var(--indigo-dim) }
.send-btn:disabled { background: var(--rule-2); cursor: not-allowed }
.quote-amount-box { flex: none; align-self: flex-end; display: flex; align-items: center; gap: 2px; height: 38px; padding: 0 8px; border: 1px solid var(--rule-2); border-radius: 8px; background: #fff; transition: border-color .15s, box-shadow .15s }
.quote-amount-box:focus-within { border-color: var(--indigo); box-shadow: 0 0 0 2px rgb(36 78 107 / .12) }
.quote-yen { font-size: 12px; font-weight: 600; color: var(--ochre) }
.quote-amount-input { width: 84px; border: 0; outline: none; background: transparent; font-size: 13px; font-family: inherit; color: var(--ink) }
.quote-amount-input::-webkit-outer-spin-button, .quote-amount-input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0 }
.status-tag { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 12px; font-weight: 500 }
.tag-pending { background: var(--ochre-w); color: var(--ochre) }
.tag-pending_seller { background: var(--cinnabar-w); color: var(--cinnabar) }
.tag-accepted, .tag-completed { background: var(--bamboo-w); color: var(--bamboo) }
.tag-rejected, .tag-cancelled { background: var(--cinnabar-w); color: var(--cinnabar) }
.tag-closed { background: var(--paper-3); color: var(--ink-3) }
.tag-confirmed { background: var(--cinnabar-w); color: var(--cinnabar) }
.tag-deal { background: var(--indigo-wash); color: var(--indigo) }
.tag-escrow_pending { background: var(--ochre-w); color: var(--ochre) }
.tag-quoted { background: var(--ochre-w); color: var(--ochre) }
.tag-delivering { background: var(--ochre-w); color: var(--ochre) }
.tag-refunded { background: var(--cinnabar-w); color: var(--cinnabar) }
.tag-expired { background: var(--paper-3); color: var(--ink-3) }
</style>

<style>
/* ── 会话 Tab 撑满抽屉剩余高度（仅含会话布局的抽屉生效，不影响其他面板） ── */
.el-drawer:has(.session-layout) .el-drawer__body { display: flex; flex-direction: column; overflow: hidden }
.el-drawer:has(.session-layout) .drawer-tools { flex: none }
.el-drawer:has(.session-layout) .dtabs { flex: none }
.el-drawer:has(.session-layout) .panel-content { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden }
/* ── 整页订单模块：会话两栏撑起视口高度，列表与聊天各自滚动 ── */
.cooperation-page .session-layout { min-height: 0; height: calc(100dvh - 330px); }
.cooperation-page .filter-bar { margin-bottom: 14px; }
.cooperation-page .order-card { background: var(--paper-2); }
</style>
