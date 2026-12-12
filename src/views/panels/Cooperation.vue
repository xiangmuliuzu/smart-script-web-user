<template>
  <PortalLayer v-model="visible" :inline="embedded" :page="embedded" :title="panelTitle" wide>
    <div :class="embedded ? 'cooperation-page' : 'panel-content'">
      <!-- ═══ 印章 Tab（整页模式）：与订单同链路，复用印章面板 ═══ -->
      <template v-if="tab === 'seal' && embedded">
        <SealPanel ref="sealPanelRef" embedded />
      </template>

      <!-- ═══ 询盘 Tab ═══ -->
      <template v-else-if="tab === 'inquiry'">
        <RightsFilters>
          <select v-model="inquiryStatus" class="toolbar-control" aria-label="询盘状态" @change="inquiryPageNum = 1; loadInquiries()"><option value="">全部状态</option><option value="pending">待处理</option><option value="quoted">议价中</option><option value="deal">已达成</option><option value="rejected">已拒绝</option><option value="closed">已关闭</option></select>
          <input v-model="inquiryKeyword" class="toolbar-control" type="search" aria-label="搜索询盘" placeholder="搜索作品/询盘号" @keyup.enter="inquiryPageNum = 1; loadInquiries()">
        </RightsFilters>
        <TradeRecordPager :page="inquiryPageNum" :page-size="pageSize" :total="inquiryTotal" label="我收到的询盘"
                          :pending="inquiryPending" :error="inquiryError" :retry="loadInquiries" empty-text="暂无询盘记录"
                          @update:page="inquiryPageNum = $event; loadInquiries()">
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
                  <button v-if="isSellerOf(inq) && inq.status === 'pending'" type="button" class="btn sm ghost" @click="doRejectInquiry(inq)">拒绝</button>
                  <button v-if="canCancelInquiry(inq)" type="button" class="btn sm ghost" :disabled="inquiryCancellingId === inq.inquiryId" @click="doCancelInquiry(inq)">取消询盘</button>
                  <button v-if="isSellerOf(inq) && inq.status === 'pending'" type="button" class="btn sm" @click="doAcceptInquiry(inq)">接受</button>
                  <button v-if="['quoted', 'deal'].includes(inq.status)" type="button" class="btn sm" :disabled="inq._openingSession" @click="openSessionForInquiry(inq)">{{ inq._hasSession ? '进入交易会话' : '创建交易会话' }}</button>
                </div>
              </div>
            </div>
          </div>
        </TradeRecordPager>
      </template>

      <!-- ═══ 会话 Tab ═══ -->
      <template v-else-if="tab === 'session'">
        <div class="session-layout">
          <div class="session-list-panel">
            <div class="session-search" @keydown.esc="closeSessionSearch">
              <button ref="sessionSearchToggle" type="button" class="session-search-toggle" :aria-label="sessionSearchOpen ? '收起搜索' : '搜索会话'" :aria-expanded="sessionSearchOpen" :aria-controls="sessionSearchId" @click="toggleSessionSearch">
                <el-icon aria-hidden="true"><Search /></el-icon>
              </button>
              <input v-show="sessionSearchOpen" :id="sessionSearchId" ref="sessionSearchInput" v-model="sessionKeyword" class="filter-input session-search-input" type="search" :aria-label="demandSessions ? '搜索任务会话' : '搜索交易会话'" placeholder="搜索会话/对方/消息">
            </div>
            <LoadState :pending="sessionListPending" :error="sessionListError" :retry="loadSessions" />
            <div v-if="!sessionListPending && !sessionListError && !sessions.length" class="load-state"><p>{{ demandSessions ? '暂无任务会话' : '暂无交易会话' }}</p></div>
            <div v-else-if="!sessionListPending && sessions.length && !filteredSessions.length" class="load-state"><p>无匹配会话</p></div>
            <button v-for="s in filteredSessions" :key="s.sessionId" type="button" class="session-item" :class="{ active: chatSessionId === s.sessionId }" :aria-pressed="chatSessionId === s.sessionId" @click="selectSession(s)">
              <span class="session-top"><b>《{{ s.businessName || '会话#' + s.sessionId }}》</b><span v-if="s.unread" class="unread-badge">{{ s.unread }}</span></span>
              <span class="session-last" :title="sessionPreview(s)">{{ sessionPreview(s) }}</span>
            </button>
          </div>
          <div class="session-chat-panel">
            <template v-if="chatSessionId">
              <div v-if="activeSessionInquiryId && quoteState !== 'ready'" class="negotiation-bar" role="status">
                <button v-if="quoteState === 'error'" type="button" class="btn sm quiet" @click="loadLatestQuote()">最新报价加载失败，点击重试</button>
                <span v-else>正在核对报价…</span>
              </div>
              <div v-else-if="activeSessionInquiryId" class="negotiation-bar" :class="'neg-bar-' + negTone">
                <span class="neg-amount">{{ negAmountYuan }}</span>
                <span v-if="quoteAccepted" class="neg-deal">已成交</span>
                <span v-else class="neg-source cost">{{ negSource }}<template v-if="quotePending && !canAcceptLatest"> · 等待对方确认</template></span>
                <div class="neg-actions">
                  <button v-if="quoteHistory.length > 1" type="button" class="btn sm quiet" :aria-expanded="quoteHistoryOpen" @click="quoteHistoryOpen = !quoteHistoryOpen">报价历史（{{ historyTotal }}）</button>
                  <button v-if="quoteAccepted" type="button" class="btn sm quiet" @click="openOrderBySession">查看订单</button>
                  <template v-else>
                    <button ref="quoteToggle" type="button" class="btn sm quiet" :aria-expanded="quoteVisible" :aria-controls="quotePanelId" @click="toggleQuote">{{ quoteAction }}</button>
                    <button v-if="canAcceptLatest" type="button" class="btn sm" @click="doAcceptLatestQuote">接受</button>
                  </template>
                </div>
              </div>
              <button v-if="historyError" type="button" class="btn sm quiet" @click="loadQuoteHistory()">报价历史加载失败，重试</button>
              <div v-if="quoteHistoryOpen && quoteHistory.length" class="quote-history">
                <div v-for="(q, i) in quoteHistory" :key="q.quoteId" class="quote-history-row" :class="{ latest: i === 0 }">
                  <span class="qh-round">第 {{ historyTotal - i }} 轮</span>
                  <span class="qh-who">{{ q.quoterRole === 'seller' ? '卖方报价' : '买方议价' }}<template v-if="q.quoterName"> · {{ q.quoterName }}</template></span>
                  <span class="qh-amount">{{ moneyFromFen(q.price) }}</span>
                  <span class="qh-meta">{{ licenseLabel(q.licenseType) }} · {{ quoteStatusLabel(q.status) }} · {{ dateText(q.createdAt) }}</span>
                  <span v-if="q.description" class="qh-desc">{{ q.description }}</span>
                </div>
                <button v-if="quoteHistory.length < historyTotal" type="button" class="btn sm quiet" @click="loadQuoteHistory(true)">加载更早报价</button>
              </div>
              <div class="chat-messages" ref="chatBodyEl">
                <LoadState :pending="chatLoading" />
                <p v-if="chatError" class="cost">加载失败：{{ chatError }}</p>
                <template v-if="!chatLoading">
                  <p v-if="!chatMessages.length" class="cost" style="text-align:center">暂无消息，开始沟通吧</p>
                  <template v-for="{ msg, order, dealAmount, marker } in tradeTimeline" :key="msg.msgId || msg.messageId">
                    <time v-if="marker" class="conversation-time" :datetime="marker.iso">{{ marker.label }}</time>
                    <button v-if="order" type="button" class="order-sys-msg" @click="goToOrder(order)">
                      <span><b>{{ dealAmount ? '已成交 · ' + dealAmount : '订单已生成' }}</b><small v-if="order.orderNo">{{ order.orderNo }}</small></span>
                      <span>查看订单 ›</span>
                    </button>
                    <div v-else-if="!demandSessions && isQuoteSysMsg(msg)" class="quote-sys-msg" :class="'qsys-' + parseQuoteSysMsg(msg.content).tag">{{ parseQuoteSysMsg(msg.content).label }}</div>
                    <div v-else-if="msg.recalled" class="recalled-msg">{{ Number(msg.senderId) === userId ? '你撤回了一条消息' : '对方撤回了一条消息' }}</div>
                    <div v-else class="trade-chat-message" :class="{ me: isMyMessage(msg) }">
                      <el-avatar v-if="!msg.isSystem && msg.msgType !== 'SYSTEM'" class="trade-chat-avatar" :size="34"
                                 :src="messageAvatar(msg)" :alt="messageName(msg) + '的头像'">{{ Array.from(messageName(msg))[0] }}</el-avatar>
                      <div class="chat-bubble">
                        <div v-if="!isMyMessage(msg)" class="bubble-name cost">{{ messageName(msg) }}</div>
                        <div class="bubble-body">
                          <div v-if="msg.quoteMessageId" class="bubble-quote">{{ msg.quoteRecalled ? '原消息已撤回' : (msg.quoteSender || '引用') + '：' + (msg.quoteText || '') }}</div>
                          {{ msg.content }}
                        </div>
                        <div v-if="canQuote(msg) || canRecall(msg)" class="bubble-actions">
                          <button v-if="canQuote(msg)" type="button" class="quote-btn" @click="startQuote(msg)">引用</button>
                          <button v-if="canRecall(msg)" type="button" class="recall-btn" :disabled="recalling" @click="recallMessage(msg)">撤回</button>
                        </div>
                      </div>
                    </div>
                  </template>
                </template>
              </div>
              <div class="chat-composer" @keydown.esc="closeComposerPanel">
                <div v-if="!demandSessions" v-show="templateVisible" :id="templatePanelId" class="chat-popover">
                  <TradeTemplatePanel :key="chatSessionId" v-model:visible="templateVisible" :session-id="chatSessionId" :inquiry-id="activeSessionInquiryId" :is-buyer="isCurrentBuyer" :license-type="currentLicenseType" :allow-quote="canQuoteTrade" @sent="onTemplateSent" />
                </div>
                <form v-show="quoteVisible" :id="quotePanelId" class="chat-popover quote-popover" :aria-label="quoteAction" @submit.prevent="sendTradeQuote">
                  <label class="quote-amount-box">
                    <span class="quote-yen" aria-hidden="true">¥</span>
                    <input ref="quoteField" v-model="quoteAmountInput" class="quote-amount-input" type="number" min="0.01" step="0.01" :aria-label="quoteAction + '金额'" placeholder="输入金额" />
                  </label>
                  <button type="submit" class="btn sm" :disabled="quoteSending || !quoteChanged">{{ quoteSending ? '发送中…' : '发送' + quoteAction }}</button>
                  <button type="button" class="btn sm quiet" @click="closeComposerPanel">取消</button>
                </form>
                <div v-if="chatQuoting" class="chat-quote-bar">
                  <span>引用 {{ Number(chatQuoting.senderId) === userId ? '我' : chatQuoting.senderName || '对方' }}：{{ chatQuoting.content }}</span>
                  <button type="button" aria-label="取消引用" @click="chatQuoting = null">×</button>
                </div>
                <form class="chat-input-row" @submit.prevent="sendFreeText">
                  <button v-if="!demandSessions" ref="templateToggle" type="button" class="template-toggle-btn" :class="{ active: templateVisible }" :aria-expanded="templateVisible" :aria-controls="templatePanelId" @click="toggleTemplates">常用语</button>
                  <textarea v-model="chatInput" class="chat-textarea" rows="1" aria-label="消息内容" placeholder="输入消息" @keydown.enter.exact.prevent="sendFreeText"></textarea>
                  <button type="submit" class="send-btn" :disabled="chatSending || !chatInput.trim()">发送</button>
                </form>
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
        <RightsFilters>
          <select v-model="orderStatus" class="toolbar-control" aria-label="订单状态" @change="orderPageNum = 1; loadOrders()"><option value="">全部状态</option><option value="confirmed">待签署</option><option value="paying">付款中</option><option value="delivering">交割中</option><option value="completed">已完成</option></select>
          <input v-model="orderKeyword" class="toolbar-control" type="search" aria-label="搜索订单" placeholder="搜索订单号/作品/对方" @keyup.enter="orderPageNum = 1; loadOrders()" />
        </RightsFilters>
        <div class="order-roles" role="group" aria-label="订单角色">
          <button type="button" class="btn sm quiet order-role" :aria-pressed="orderRole === 'seller'" @click="switchOrderRole('seller')">我卖出的订单</button>
          <button type="button" class="btn sm quiet order-role" :aria-pressed="orderRole === 'buyer'" @click="switchOrderRole('buyer')">我买到的订单</button>
        </div>
        <p v-if="orderRefreshing" class="order-refresh-note" role="status">正在更新订单…</p>
        <TradeRecordPager :page="orderPageNum" :page-size="pageSize" :total="orderTotal" label="订单"
                          :pending="orderPending" :error="orderError" :retry="loadOrders" empty-text="暂无订单"
                          @update:page="goToOrderPage">
          <div v-for="o in orders" :key="o.orderId" class="order-card" :data-focus="'order-' + o.orderId">
            <div class="order-cover">
              <img v-if="o.workCover" :src="coverUrl(o.workCover)" alt="" loading="lazy" decoding="async" />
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
                <div v-for="(step, i) in orderProgressSteps" :key="step.key" class="progress-step" :class="{ active: getProgressIndex(o) >= i, current: getProgressIndex(o) === i, terminated: isTerminalOrder(o) && getProgressIndex(o) < i, skipped: i === 0 && !o.contractId }">
                  <span class="progress-dot"></span>
                  <span class="progress-label">{{ step.label }}</span>
                </div>
              </div>
              <div class="order-foot">
                <span class="cost">创建于 {{ dateText(o.createdAt) }}</span>
                <fieldset class="foot-actions" :disabled="orderRefreshing">
                  <button v-if="!isTerminalOrder(o) && o.contractId" class="btn sm quiet" @click="openOrderContract(o)">查看合同</button>
                  <button v-if="isBuyerOfOrder(o) && (o.status === 'confirmed' || (o.status === 'paying' && !o.contractId))" class="btn sm ghost" @click="doCancelOrder(o)">取消订单</button>
                  <button v-if="isBuyerOfOrder(o) && o.status === 'paying'" class="btn sm" @click="doPayOrder(o)">付款</button>
                  <button v-if="isSellerOf(o) && o.status === 'delivering'" class="btn sm" :class="{ quiet: o.deliveryStatus == null || isDeliveryUploaded(o) }" @click="goOrderDelivery(o)">{{ o.deliveryStatus == null ? '查看交割' : isDeliveryUploaded(o) ? '等待买家收货' : '去交割' }}</button>
                  <button v-if="isBuyerOfOrder(o) && o.status === 'delivering'" class="btn sm" :class="{ quiet: !isDeliveryUploaded(o) }" @click="goOrderDelivery(o)">{{ isDeliveryUploaded(o) ? '去确认收货' : '查看交割' }}</button>
                </fieldset>
              </div>
            </div>
          </div>
        </TradeRecordPager>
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
    <el-dialog v-model="paymentVisible" :title="paymentSandboxUnavailable ? '订单支付' : '支付宝沙箱支付'" width="min(360px, 94vw)" append-to-body>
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
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import QRCode from 'qrcode'
import PortalLayer from '../../components/PortalLayer.vue'
import LoadState from '../../components/LoadState.vue'
import TradeRecordPager from '../../components/TradeRecordPager.vue'
import { useWorkPageSize } from '../../utils/workPageSize.js'
import RightsFilters from './RightsFilters.vue'
import SealPanel from './seal/SealPanel.vue'
import ContractPanel from '../../components/trade/ContractPanel.vue'
import ContractSignDialog from '../../components/trade/ContractSignDialog.vue'
import TradeTemplatePanel from '../../components/trade/TradeTemplatePanel.vue'
import { usePortal } from '../../utils/portal.js'
import { avatarUrl, contractHtml } from '../../utils/avatarUrl.js'
import { dateText, money, asList } from '../../utils/creator.js'
import { chatTimeline } from '../../utils/chatTime.js'
import { orderStatusLabel } from '../../utils/orderTodo.js'
import { isRealtimeConnected, onRealtime } from '../../utils/realtime-socket.js'
import { downloadProfileFile } from '../../utils/copyright.js'

const props = defineProps({ modelValue: Boolean, initialTab: String, initialSessionId: String, demandSessions: Boolean, initialOrderRole: String, initialOrderId: String, orderSearch: { type: String, default: '' }, initialKeyword: { type: String, default: '' }, embedded: Boolean })
const emit = defineEmits(['update:modelValue'])
const { api, user, handleError, goWorksModule, openTradeSession, openDeliveryByOrder, refreshUnread, orderFirstPage } = usePortal()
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
const inquiryCancellingId = ref(null)
const pageSize = useWorkPageSize(2)

let inquiryRequest = 0
async function loadInquiries() {
  const request = ++inquiryRequest
  inquiryPending.value = true
  inquiryError.value = ''
  try {
    const params = { role: 'seller', pageNum: inquiryPageNum.value, pageSize: pageSize.value }
    if (inquiryStatus.value) params.status = inquiryStatus.value
    if (inquiryKeyword.value.trim()) params.keyword = inquiryKeyword.value.trim()
    const result = await api.value.listInquiries(params)
    if (request !== inquiryRequest || disposed) return
    const total = Number(result?.total) || 0
    inquiryTotal.value = total
    const lastPage = Math.max(1, Math.ceil(total / params.pageSize))
    if (params.pageNum > lastPage) {
      inquiryPageNum.value = lastPage
      return loadInquiries()
    }
    inquiries.value = asList(result)
    syncSessionFlags()
  } catch (e) {
    if (request !== inquiryRequest || disposed) return
    inquiryError.value = e.message
    await handleError(e)
  } finally {
    if (request === inquiryRequest) inquiryPending.value = false
  }
}

async function doAcceptInquiry(inq) {
  try { await ElMessageBox.confirm('接受询盘后进入议价阶段，确定吗？', '确认接受', { type: 'warning' }); await api.value.acceptInquiry(inq.inquiryId); ElMessage.success('已接受询盘，进入交易会话'); inq.status = 'quoted'; await openSessionForInquiry(inq) } catch (e) { if (e !== 'cancel') await handleError(e) }
}
async function doRejectInquiry(inq) {
  try { await ElMessageBox.confirm('拒绝后询盘将关闭，确定吗？', '确认拒绝', { type: 'warning' }); await api.value.rejectInquiry(inq.inquiryId); ElMessage.success('已拒绝询盘'); inq.status = 'rejected' } catch (e) { if (e !== 'cancel') await handleError(e) }
}

// 取消询盘：本列表恒为卖方视角「我收到的」（role=seller 写死在 loadInquiries），仅卖方本人且状态可关时渲染；
// 后端 close 状态机为 pending/quoted/rejected → closed（accepted 存量兼容），关闭后通知买方。
const canCancelInquiry = inq => isSellerOf(inq) && ['pending', 'quoted', 'rejected', 'accepted'].includes(inq?.status)
async function doCancelInquiry(inq) {
  if (!inq?.inquiryId || inquiryCancellingId.value === inq.inquiryId) return
  try { await ElMessageBox.confirm('确定取消该询盘吗？取消后无法恢复，买方将收到询盘关闭通知。', '取消询盘', { type: 'warning', confirmButtonText: '确定取消', cancelButtonText: '再想想' }) } catch { return }
  inquiryCancellingId.value = inq.inquiryId
  try { await api.value.closeInquiry(inq.inquiryId); ElMessage.success('询盘已取消'); await loadInquiries() } catch (e) { await handleError(e) }
  finally { inquiryCancellingId.value = null }
}

async function openSessionForInquiry(inq) {
  if (inq._openingSession) return
  inq._openingSession = true
  try {
    const sessionId = inq._sessionId || (await api.value.createTradeChat(inq.inquiryId))?.sessionId
    if (disposed || tab.value !== 'inquiry') return
    if (!sessionId) throw new Error('暂时无法打开交易会话，请重试')
    inq._hasSession = true
    inq._sessionId = sessionId
    openTradeSession(sessionId)
  } catch (e) { if (!disposed) await handleError(e) }
  finally { inq._openingSession = false }
}

// ── 订单跳转：接受报价动作、议价栏「查看订单」、消息流 [订单] 卡片共用 ──
function goToOrder(order) {
  if (!order?.orderId) return
  return goWorksModule('orders', 'order', {
    orderId: order.orderId,
    role: isCurrentBuyer.value ? 'buyer' : 'seller',
    ...(order.orderNo ? { q: order.orderNo } : {}),
  })
}

async function focusOrder() {
  const id = Number(orderFocusId.value)
  if (!id) return
  await nextTick()
  const el = document.querySelector(`[data-focus="order-${id}"]`)
  if (el) {
    orderFocusId.value = ''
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
    if (order?.orderId) await goToOrder(order)
    else ElMessage.warning('尚未查询到关联订单')
  } catch (e) { await handleError(e) }
}

/** 解析 [订单]{json} 系统消息载荷；JSON 无效返回 null（回落为普通消息渲染） */
function orderCardOf(msg) {
  if (!msg || (!msg.isSystem && msg.msgType !== 'SYSTEM')) return null
  const c = msg.content || ''
  if (!c.startsWith('[订单]')) return null
  try {
    const p = JSON.parse(c.slice('[订单]'.length))
    return Number(p?.orderId) ? { orderId: Number(p.orderId), orderNo: p.orderNo || '' } : null
  } catch { return null }
}

function dealAmountOf(msg) {
  if (!msg || (!msg.isSystem && msg.msgType !== 'SYSTEM')) return ''
  const match = msg.content?.match(/^\[接受\].*成交金额\s*[¥￥]\s*([\d.,]+)\s*[，,]\s*订单已生成/)
  return match ? money(Number(match[1].replaceAll(',', ''))) : ''
}



// ── 会话列表 ──
const sessions = ref([])
const sessionListPending = ref(false)
const sessionListError = ref('')
const activeSessionInquiryId = ref(null)
const requestedSessionId = ref(props.initialSessionId)
// 会话列表为全量返回（无分页），搜索走客户端过滤：按会话名/对方昵称/最后一条消息模糊匹配
const sessionKeyword = ref('')
const sessionSearchOpen = ref(false)
const sessionSearchId = useId()
const sessionSearchToggle = ref(null)
const sessionSearchInput = ref(null)

async function toggleSessionSearch() {
  if (sessionSearchOpen.value) { closeSessionSearch(); return }
  sessionSearchOpen.value = true
  await nextTick()
  sessionSearchInput.value?.focus()
}

function closeSessionSearch(event) {
  if (!sessionSearchOpen.value) return
  event?.preventDefault()
  event?.stopPropagation()
  sessionSearchOpen.value = false
  sessionKeyword.value = ''
  sessionSearchToggle.value?.focus()
}

function sessionPreview(session) {
  const peer = session.peerName || '用户' + session.peerId
  const message = String(session.lastMessage || '')
  const preview = message.startsWith('[订单]') ? '订单已生成' : message.replace(/^\[(报价|议价|接受|拒绝)\]\s*/, '')
  return preview ? `${peer} · ${preview}` : peer
}
const filteredSessions = computed(() => {
  const kw = sessionKeyword.value.trim().toLowerCase()
  if (!kw) return sessions.value
  return sessions.value.filter(s =>
    String(s.businessName || '').toLowerCase().includes(kw)
    || String(s.peerName || '').toLowerCase().includes(kw)
    || String(s.lastMessage || '').toLowerCase().includes(kw))
})

async function loadSessions() {
  sessionListPending.value = true; sessionListError.value = ''
  try {
    const result = await (props.demandSessions ? api.value.listDemandSessions() : api.value.listTradeSessions())
    sessions.value = asList(result)
    syncSessionFlags()
  } catch (e) { sessionListError.value = e.message }
  finally { sessionListPending.value = false }
  await selectRequestedSession()
}

async function selectRequestedSession() {
  const id = requestedSessionId.value
  if (!id || disposed || sessionListPending.value) return
  let session = sessions.value.find(item => String(item.sessionId) === id)
  if (!session && !props.demandSessions) {
    // 新建成功后列表还没显示该会话时，按创建返回的编号打开详情。
    const detail = await api.value.getSessionDetail(id).catch(() => null)
    if (disposed || requestedSessionId.value !== id) return
    session = sessions.value.find(item => String(item.sessionId) === id)
    if (!session && detail?.sessionType === 'TRADE' && String(detail.sessionId) === id) {
      session = detail
      sessions.value.unshift(session)
    }
  }
  if (!session) {
    if (!sessionListError.value) sessionListError.value = props.demandSessions ? '暂时找不到该任务会话，请重试' : '暂时找不到该交易会话，请重试'
    return
  }
  requestedSessionId.value = ''
  await selectSession(session)
}

function syncSessionFlags() {
  const sessionInquiryIds = new Set(sessions.value.map(s => s.inquiryId).filter(Boolean))
  for (const inq of inquiries.value) {
    if (sessionInquiryIds.has(inq.inquiryId)) inq._hasSession = true
  }
}

async function selectSession(s) {
  const sessionId = s.sessionId
  if (chatSessionId.value === sessionId) return
  const version = ++sessionVersion
  stopChatPoll()
  quoteState.value = s.inquiryId ? 'loading' : 'idle'
  quoteHistory.value = []
  quoteHistoryOpen.value = false
  historyTotal.value = 0
  historyError.value = false
  ++quoteHistoryRequest
  ++quoteRequest
  chatSessionId.value = sessionId
  activeSessionInquiryId.value = s.inquiryId || null
  sessionInquiry.value = null
  latestQuote.value = null
  chatMessages.value = []
  chatLoading.value = true
  chatError.value = ''
  lastMsgId = 0
  if (s.inquiryId) {
    const inquiry = await api.value.getInquiry(s.inquiryId).catch(() => null)
    if (version !== sessionVersion || disposed) return
    sessionInquiry.value = inquiry
  }
  await loadChatMessages()
  if (version !== sessionVersion || disposed) return
  await loadLatestQuote()
  if (version !== sessionVersion || disposed) return
  if (s.unread) {
    try { await api.value.readChatSession(s.sessionId); s.unread = 0; await refreshUnread() } catch { /* 标记失败不打断阅读 */ }
  }
  if (chatSessionId.value === sessionId && !disposed) {
    await nextTick()
    if (version !== sessionVersion || disposed) return
    scrollChatBottom()
    startChatPoll()
  }
}

// ── 交易会话聊天（报价议价在聊天中完成，对齐 APP 模式） ──
const chatSessionId = ref(null)
const activeSession = computed(() => sessions.value.find(session => session.sessionId === chatSessionId.value))
const isMyMessage = message => Number(message.senderId) === userId.value

function messagePeer(message) {
  const session = activeSession.value
  return session && String(session.peerId) === String(message.senderId) ? session : null
}

function messageName(message) {
  if (isMyMessage(message)) return user.value?.nickname?.trim() || user.value?.userName?.trim() || '我'
  return message.senderName?.trim() || messagePeer(message)?.peerName?.trim() || '对方'
}

function messageAvatar(message) {
  const senderAvatar = avatarUrl(message.senderAvatar)
  if (isMyMessage(message)) return avatarUrl(user.value?.avatar) || senderAvatar
  return senderAvatar || avatarUrl(messagePeer(message)?.peerAvatar)
}

const chatSessionDetail = ref(null)
const chatMessages = ref([])
const tradeTimeline = computed(() => {
  if (props.demandSessions) return chatTimeline(chatMessages.value).map(({ message, marker }) => ({ msg: message, marker }))
  const messages = chatMessages.value.flatMap((msg, index, rows) => {
    const order = orderCardOf(msg)
    if (!order && dealAmountOf(msg) && orderCardOf(rows[index + 1])) return []
    return [{ msg, order, dealAmount: order ? dealAmountOf(rows[index - 1]) : '' }]
  })
  return chatTimeline(messages.map(({ msg }) => msg)).map(({ marker }, index) => ({ ...messages[index], marker }))
})
const chatLoading = ref(false)
const chatError = ref('')
const chatBodyEl = ref(null)
const latestQuote = ref(null)
// 报价历史（后端倒序，首项即最新轮）：议价栏可展开逐轮追溯，不必回翻聊天里的系统卡片
const quoteHistory = ref([])
const quoteHistoryOpen = ref(false)
let quoteHistoryRequest = 0
let sessionVersion = 0
let quoteRequest = 0
const historyError = ref(false)
const quoteState = ref('idle')
const historyTotal = ref(0)
// 当前会话关联的询盘：用于定型文角色过滤、授权类型与金额兜底（会话列表不携带询盘明细）
const sessionInquiry = ref(null)
const templateVisible = ref(false)
const quoteVisible = ref(false)
const templatePanelId = useId()
const quotePanelId = useId()
const templateToggle = ref(null)
const quoteToggle = ref(null)
const quoteField = ref(null)
const chatInput = ref('')
const chatSending = ref(false)
const quoteSending = ref(false)
let chatPollTimer = null
let lastMsgId = 0
let disposed = false

const negAmountYuan = computed(() => {
  if (latestQuote.value) return moneyFromFen(latestQuote.value.price)
  const inq = sessionInquiry.value || inquiries.value.find(i => i.inquiryId === activeSessionInquiryId.value)
  return moneyFromFen(inq?.budget || 0)
})
const isCurrentBuyer = computed(() => Number(sessionInquiry.value?.buyerId) === userId.value)
const quoteAction = computed(() => isCurrentBuyer.value ? '议价' : '报价')
const currentLicenseType = computed(() => sessionInquiry.value?.licenseType || latestQuote.value?.licenseType || null) // 无版权询盘不带授权类型：不再默认 exclusive，避免报价注入脏数据
const negSource = computed(() => {
  if (!latestQuote.value) return '预算金额'
  return latestQuote.value.quoterRole === 'seller' ? '卖方报价' : '买方议价'
})
const quotePending = computed(() => ['pending', 'pending_seller'].includes(latestQuote.value?.status))
const canAcceptLatest = computed(() => quoteState.value === 'ready' && quotePending.value && Number(latestQuote.value.quoterId) !== userId.value)
// 报价已被接受：议价栏对齐 APP 成交态（金额变绿 + 已成交徽标）
const quoteAccepted = computed(() => latestQuote.value?.status === 'accepted')
const canQuoteTrade = computed(() => quoteState.value === 'ready' && Boolean(activeSessionInquiryId.value) && !quoteAccepted.value)
// 议价栏色调跟随最新报价：与聊天记录报价/议价气泡四态同色
const negTone = computed(() => {
  const q = latestQuote.value
  if (!q) return 'budget'
  if (q.status === 'accepted') return 'accepted'
  if (q.status === 'rejected') return 'rejected'
  return q.quoterRole === 'seller' ? 'seller' : 'buyer'
})

// ── 独立报价输入 ──
const quoteAmountInput = ref('')
const quoteBaselineFen = computed(() => {
  if (latestQuote.value) return Number(latestQuote.value.price) || 0
  const inq = sessionInquiry.value || inquiries.value.find(i => i.inquiryId === activeSessionInquiryId.value)
  return inq?.budget == null ? null : Number(inq.budget)
})
const quoteAmountFen = computed(() => {
  const raw = String(quoteAmountInput.value || '').trim()
  if (!raw) return null
  if (!/^(?:\d{1,10}(?:\.\d{1,2})?|\.\d{1,2})$/.test(raw)) return null
  const fen = Math.round(Number(raw) * 100)
  return fen > 0 ? fen : null
})
const quoteChanged = computed(() => {
  if (!canQuoteTrade.value) return false
  const fen = quoteAmountFen.value
  if (fen == null) return false
  const base = quoteBaselineFen.value
  return base == null || fen !== Number(base)
})
const fenToInputText = fen => (fen == null ? '' : String(Number(fen) / 100))
watch(chatSessionId, () => {
  templateVisible.value = false
  quoteVisible.value = false
  chatInput.value = ''
  chatQuoting.value = null
})
watch(canQuoteTrade, allowed => { if (!allowed) quoteVisible.value = false })

function toggleTemplates() {
  quoteVisible.value = false
  templateVisible.value = !templateVisible.value
}

async function toggleQuote() {
  if (quoteVisible.value) { closeComposerPanel(); return }
  if (!canQuoteTrade.value) return
  templateVisible.value = false
  quoteAmountInput.value = fenToInputText(quoteBaselineFen.value)
  quoteVisible.value = true
  await nextTick()
  quoteField.value?.focus()
  quoteField.value?.select()
}

function closeComposerPanel(event) {
  const trigger = quoteVisible.value ? quoteToggle.value : templateVisible.value ? templateToggle.value : null
  if (trigger) event?.stopPropagation()
  quoteVisible.value = false
  templateVisible.value = false
  trigger?.focus()
}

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
  const version = sessionVersion
  const sessionId = chatSessionId.value
  if (!sessionId) return
  chatLoading.value = true; chatError.value = ''
  try {
    const msgs = await api.value.listChat(sessionId)
    if (version !== sessionVersion || disposed) return
    chatMessages.value = msgs
    lastMsgId = msgs.length ? Math.max(...msgs.map(m => m.messageId || m.msgId || 0)) : 0
  } catch (e) { if (version === sessionVersion && !disposed) chatError.value = e.message }
  finally { if (version === sessionVersion && !disposed) chatLoading.value = false }
}
/** 增量拉取新消息（仅追加，不替换旧消息，避免闪烁） */
async function pollNewMessages() {
  const version = sessionVersion
  const sessionId = chatSessionId.value
  if (!sessionId) return
  try {
    const msgs = await api.value.listChat(sessionId)
    if (version !== sessionVersion || disposed) return
    const newMsgs = msgs.filter(m => (m.messageId || m.msgId || 0) > lastMsgId)
    if (newMsgs.length) {
      chatMessages.value.push(...newMsgs)
      lastMsgId = Math.max(...msgs.map(m => m.messageId || m.msgId || 0))
      // 新到报价/议价/接受/拒绝系统卡片时同步刷新议价栏与报价历史
      if (newMsgs.some(isQuoteSysMsg)) await loadLatestQuote()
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
  const request = ++quoteRequest
  quoteState.value = 'loading'
  try {
    const quote = await api.value.getLatestQuote(inqId)
    if (request !== quoteRequest || disposed || activeSessionInquiryId.value !== inqId) return
    latestQuote.value = quote
    quoteState.value = 'ready'
    await loadQuoteHistory()
  } catch {
    if (request === quoteRequest && !disposed) quoteState.value = 'error'
  }
}
async function loadQuoteHistory(append = false) {
  const inqId = activeSessionInquiryId.value
  if (!inqId) return
  const request = ++quoteHistoryRequest
  const page = append ? Math.floor(quoteHistory.value.length / 50) + 1 : 1
  try {
    const result = await api.value.listQuotes(inqId, page)
    if (request !== quoteHistoryRequest || disposed || activeSessionInquiryId.value !== inqId) return
    const rows = asList(result)
    quoteHistory.value = append ? [...quoteHistory.value, ...rows] : rows
    historyTotal.value = Number(result?.total ?? quoteHistory.value.length)
    historyError.value = false
  } catch {
    if (request === quoteHistoryRequest && !disposed) historyError.value = true
  }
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
  if (disposed || tab.value !== 'session' || !chatSessionId.value) return
  const delay = isRealtimeConnected() ? CHAT_POLL_CONNECTED_MS : CHAT_POLL_DISCONNECTED_MS
  chatPollTimer = setInterval(() => { if (chatSessionId.value && tab.value === 'session') pollNewMessages() }, delay)
}
function stopChatPoll() {
  if (chatPollTimer) { clearInterval(chatPollTimer); chatPollTimer = null }
}

async function appendSentMessage(msg) {
  const id = msg?.messageId || msg?.msgId
  if (msg && (!id || !chatMessages.value.some(item => (item.messageId || item.msgId) === id))) {
    chatMessages.value.push(msg)
    if (id > lastMsgId) lastMsgId = id
    const session = sessions.value.find(item => item.sessionId === chatSessionId.value)
    if (session && msg.content) session.lastMessage = msg.content
  }
  await nextTick()
  scrollChatBottom()
}

async function onTemplateSent(msg, sessionId) {
  if (disposed || chatSessionId.value !== sessionId) return
  if (templateVisible.value) closeComposerPanel()
  await appendSentMessage(msg)
  await loadLatestQuote()
  await pollNewMessages()
}

async function sendFreeText() {
  const sessionId = chatSessionId.value
  const content = chatInput.value.trim()
  if (!sessionId || chatSending.value || !content) return
  chatSending.value = true
  try {
    const msg = await api.value.sendChat(sessionId, content, chatQuoting.value?.messageId)
    if (!msg) throw new Error('发送响应不完整，请刷新会话确认')
    if (chatSessionId.value !== sessionId || disposed) return
    if (chatInput.value.trim() === content) chatInput.value = ''
    chatQuoting.value = null
    await appendSentMessage(msg)
  } catch (e) {
    ElMessage.error('发送失败：' + (e?.message || e))
  } finally {
    chatSending.value = false
  }
}

async function sendTradeQuote() {
  const sessionId = chatSessionId.value
  if (!sessionId || quoteSending.value || !quoteChanged.value) return
  const action = quoteAction.value
  const body = { inquiryId: Number(activeSessionInquiryId.value), price: quoteAmountFen.value, licenseType: currentLicenseType.value }
  quoteSending.value = true
  try {
    if (isCurrentBuyer.value) await api.value.counterOffer(body)
    else await api.value.createQuote(body)
    if (chatSessionId.value !== sessionId || disposed) return
    if (quoteVisible.value) closeComposerPanel()
    await Promise.all([loadLatestQuote(), loadChatMessages()])
    await nextTick()
    scrollChatBottom()
    ElMessage.success(action + '已发送')
  } catch (e) { await handleError(e) }
  finally { quoteSending.value = false }
}

async function doAcceptLatestQuote() {
  if (!canAcceptLatest.value) return
  const version = sessionVersion
  const { quoteId, price } = latestQuote.value
  try {
    await ElMessageBox.confirm(`接受 ${moneyFromFen(price)} 的报价后将直接生成授权订单，确定吗？`, '确认接受报价', { type: 'warning' })
    if (disposed || version !== sessionVersion || !canAcceptLatest.value ||
        latestQuote.value.quoteId !== quoteId || latestQuote.value.price !== price) {
      return ElMessage.warning('会话或报价已变化，请重新确认')
    }
    const r = await api.value.acceptQuote(quoteId, price)
    if (disposed || version !== sessionVersion) return
    ElMessage.success('已接受报价' + (r?.orderId ? '，订单已生成' : ''))
    await loadLatestQuote()
    await loadChatMessages()
    await loadInquiries()
    if (r?.orderId) await goToOrder(r)
  } catch (e) {
    if (e === 'cancel' || e === 'close' || disposed || version !== sessionVersion) return
    await handleError(e)
    if (!disposed && version === sessionVersion) await loadLatestQuote()
  }
}

// ── 订单 ──
const orders = ref([])
const orderPending = ref(false)
const orderRefreshing = ref(false)
const orderError = ref('')
const orderStatus = ref('')
const orderKeyword = ref(props.initialKeyword || '')
const orderPageNum = ref(1)
const orderTotal = ref(0)
const orderRole = ref('seller')
const orderFocusId = ref(props.initialOrderId)

function switchOrderRole(role) {
  if (orderRole.value === role) return
  orderRole.value = role
  orderPageNum.value = 1
  loadOrders()
}

/** 交割单是否已提交材料（待确认 / 已完成），用于交割中订单按钮文案。 */
const isDeliveryUploaded = o => ['pending_confirm', 'completed'].includes(o?.deliveryStatus)

function attachDeliveryStatus(rows, request) {
  const delivering = rows.filter(o => o?.status === 'delivering' && o?.orderId)
  for (const order of delivering) {
    api.value.getDeliveryByOrder(order.orderId).catch(() => null).then(delivery => {
      if (request === orderRequest && !disposed) order.deliveryStatus = delivery?.status || ''
    })
  }
}

let orderRequest = 0
let nextOrderPage = null

function goToOrderPage(page) {
  orderPageNum.value = page
  return loadOrders({ reusePrefetch: true })
}

function openOrders() {
  orderPageNum.value = 1
  return loadOrders({ showPreview: true })
}

function prefetchNextOrderPage(params, lastPage, request) {
  if (params.pageNum >= lastPage) return
  const next = { ...params, pageNum: params.pageNum + 1 }
  setTimeout(() => {
    if (request !== orderRequest || disposed || (!props.embedded && !visible.value) || tab.value !== 'order') return
    const page = { key: JSON.stringify(next), expiresAt: Date.now() + 20_000 }
    page.pending = api.value.listOrders(next).then(result => (page.result = result), () => null)
    nextOrderPage = page
  }, 0)
}

async function loadOrders({ reusePrefetch = false, showPreview = false } = {}) {
  const request = ++orderRequest
  const prefetched = reusePrefetch ? nextOrderPage : null
  nextOrderPage = null
  orderPending.value = true
  orderRefreshing.value = false
  orderError.value = ''
  try {
    const params = { role: orderRole.value, pageNum: orderPageNum.value, pageSize: pageSize.value }
    if (orderStatus.value) params.status = orderStatus.value
    if (orderKeyword.value.trim()) params.keyword = orderKeyword.value.trim()
    const focusId = String(orderFocusId.value || '')
    const firstPage = params.pageNum === 1 && !params.status && !params.keyword && !focusId
    const preview = firstPage && showPreview ? orderFirstPage.peek(params) : null
    if (preview && asList(preview).length) {
      orders.value = asList(preview)
      orderTotal.value = Number(preview.total) || 0
      orderRefreshing.value = true
      orderPending.value = false
    }
    if (focusId && !params.keyword) {
      const record = await api.value.getOrder(focusId).catch(() => null)
      if (request !== orderRequest || disposed) return
      if (record?.orderNo) {
        orderKeyword.value = record.orderNo
        params.keyword = record.orderNo
        await nextTick()
        clearTimeout(orderSearchTimer)
      }
    }
    const cached = prefetched?.key === JSON.stringify(params) && prefetched.expiresAt > Date.now()
      ? prefetched.result ?? await prefetched.pending : null
    if (request !== orderRequest || disposed) return
    const result = cached ?? await (firstPage ? orderFirstPage.load(params, showPreview) : api.value.listOrders(params))
    if (request !== orderRequest || disposed) return
    const total = Number(result?.total) || 0
    orderTotal.value = total
    const lastPage = Math.max(1, Math.ceil(total / params.pageSize))
    if (params.pageNum > lastPage) {
      orderPageNum.value = lastPage
      return loadOrders()
    }
    orders.value = asList(result).map(order => ({ ...order }))
    attachDeliveryStatus(orders.value, request)
    if (!focusId) prefetchNextOrderPage(params, lastPage, request)
  } catch (e) {
    if (request !== orderRequest || disposed) return
    orderError.value = e.message
    await handleError(e)
  } finally {
    if (request === orderRequest) {
      orderPending.value = false
      orderRefreshing.value = false
    }
  }
  if (request === orderRequest && !disposed && !orderError.value) await focusOrder()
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

// 取消订单：仅买方可发起，合同未签满且付款前（confirmed，或无合同免签单的未付款 paying）有效；签满/付款后不可直接取消，卖方永不可取消
async function doCancelOrder(o) {
  let reason = ''
  try {
    const res = await ElMessageBox.prompt('确定取消该订单吗？仅合同签署完成前（或免签单付款前）可取消；合同签满或付款后不可取消且不支持退款，如需终止请联系平台。可填写取消原因（选填）。', '取消订单', { type: 'warning', inputPlaceholder: '取消原因（选填）', confirmButtonText: '确定取消', cancelButtonText: '再想想', inputValidator: v => (v && v.length > 200) ? '原因不超过200字' : true })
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

// ── Tab 切换自动加载 ──
let inquirySearchTimer = null
watch(inquiryKeyword, () => { clearTimeout(inquirySearchTimer); inquirySearchTimer = setTimeout(() => { inquiryPageNum.value = 1; loadInquiries() }, 300) })
let orderSearchTimer = null
watch(orderKeyword, () => { clearTimeout(orderSearchTimer); orderSearchTimer = setTimeout(() => { orderPageNum.value = 1; loadOrders() }, 300) })
watch(pageSize, () => {
  orderPageNum.value = 1
  inquiryPageNum.value = 1
  if (tab.value === 'order') loadOrders()
  else if (tab.value === 'inquiry') loadInquiries()
})
watch(tab, v => {
  templateVisible.value = false
  quoteVisible.value = false
  if (v === 'inquiry') loadInquiries()
  else if (v === 'session') loadSessions()
  else if (v === 'contract') nextTick(() => contractPanelRef.value?.refresh())
  else if (v === 'order') openOrders()
})
// 整页模式没有抽屉/弹窗的开关，initialTab 变化即切换模块 Tab。
watch(() => props.initialTab, v => { if (v && (!props.embedded || SELLER_TABS.includes(v))) tab.value = v })
function applyOrderSearch(value) {
  if (value) { orderStatus.value = ''; orderPageNum.value = 1 }
  orderKeyword.value = value
}
watch(() => props.orderSearch, applyOrderSearch)
watch(() => props.initialKeyword, value => {
  inquiryStatus.value = ''
  inquiryPageNum.value = 1
  inquiryKeyword.value = value
})
watch(() => props.initialOrderRole, value => { if (value) orderRole.value = value }, { immediate: true })
watch(() => props.initialOrderId, value => {
  orderFocusId.value = value
  if (value && tab.value === 'order') {
    orderPageNum.value = 1
    orderStatus.value = ''
    clearTimeout(orderSearchTimer)
    loadOrders()
  }
})
watch(() => props.initialSessionId, value => { requestedSessionId.value = value; selectRequestedSession() })
watch(() => props.modelValue, v => { if (v) { const targetTab = props.initialTab || 'inquiry'; const changed = tab.value !== targetTab; tab.value = targetTab; applyOrderSearch(props.orderSearch); if (!changed) refreshTradeLists() } })
// 交易状态实时刷新：对方在本端之外完成询盘/报价/签署/付款等动作后，后端经 notification/contract 帧推送，
// 本组件此前只听 chat 帧，列表状态不变、必须手动刷新页面才变化；重连补拉与页面切回可见时同样补刷一次。
function refreshTradeLists() {
  if (disposed) return
  if (tab.value === 'inquiry') loadInquiries()
  else if (tab.value === 'order') loadOrders()
  else if (tab.value === 'session') loadSessions()
  else if (tab.value === 'contract') nextTick(() => contractPanelRef.value?.refresh())
}
function recoverTradeView() {
  if (disposed) return
  refreshTradeLists()
  if (tab.value === 'session' && chatSessionId.value) {
    pollNewMessages()
    loadLatestQuote()
  }
}
function onVisibilityChange() { if (document.visibilityState === 'visible') recoverTradeView() }
// 订单页打开的合同预览/签署弹窗也要听合同帧：对方修改或签署后，关掉我方旧签署弹窗并刷新预览与订单列表
function onTradeContractFrame(frame) {
  const cid = Number(frame?.contractId) || 0
  const watching = cid !== 0 && Number(orderContract.value?.contractId) === cid
  if (watching && orderSignVisible.value) {
    const bySelf = frame.operatorUserId != null && Number(frame.operatorUserId) === userId.value
    if (!bySelf) orderSignVisible.value = false
  }
  if (watching) reloadOrderContract()
  else if (tab.value === 'order') loadOrders()
  else if (tab.value === 'contract') nextTick(() => contractPanelRef.value?.refresh())
}
let realtimeOff = []
onMounted(() => {
  applyOrderSearch(props.orderSearch)
  if (tab.value === 'session') loadSessions()
  else if (tab.value === 'order') openOrders()
  else if (tab.value === 'inquiry') loadInquiries()
  realtimeOff = [
    onRealtime('connected', startChatPoll),
    onRealtime('disconnected', startChatPoll),
    onRealtime('notification', refreshTradeLists),
    onRealtime('reconnect', recoverTradeView),
    // 合同帧主要影响订单状态（签满 confirmed→paying、作废回滚）；合同页签由 ContractPanel 自行处理弹窗与刷新
    onRealtime('contract', onTradeContractFrame),
    onRealtime('chat', frame => {
      if (tab.value !== 'session') return
      if (chatSessionId.value && String(frame?.sessionId || '') === String(chatSessionId.value)) pollNewMessages()
      else loadSessions()
    })
  ]
  window.addEventListener('online', recoverTradeView)
  document.addEventListener('visibilitychange', onVisibilityChange)
})
onUnmounted(() => { disposed = true; clearTimeout(inquirySearchTimer); clearTimeout(orderSearchTimer); window.removeEventListener('online', recoverTradeView); document.removeEventListener('visibilitychange', onVisibilityChange); realtimeOff.forEach(off => off()); realtimeOff = []; stopChatPoll(); if (paymentRotateTimer) clearInterval(paymentRotateTimer) })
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
.session-list-panel { width: clamp(110px, 32%, 220px); flex-shrink: 0; border-right: 1px solid var(--rule); overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--rule-2) transparent; background: var(--paper-3) }
.session-search { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 6px; padding: 8px; background: var(--paper-3); border-bottom: 1px solid var(--rule) }
.session-search-toggle { display: grid; place-items: center; flex: none; width: 30px; height: 30px; padding: 0; border: 1px solid var(--rule-2); border-radius: var(--radius); background: var(--paper-2); color: var(--indigo); font-size: 16px }
.session-search-toggle:hover, .session-search-toggle[aria-expanded='true'] { background: var(--indigo-wash) }
.session-search .session-search-input { flex: 1; min-width: 0; width: auto; height: 30px; border-radius: var(--radius); box-sizing: border-box }
.session-item { display: grid; gap: 3px; width: 100%; padding: 8px 10px; border: 0; border-left: 3px solid transparent; background: transparent; text-align: left; transition: background .12s }
.session-item:hover, .session-item.active { background: var(--indigo-wash) }
.session-item.active { border-left-color: var(--indigo) }
.session-item:focus-visible { outline-offset: -3px }
.session-top { display: flex; align-items: center; justify-content: space-between; gap: 4px }
.session-top b { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.unread-badge { background: var(--cinnabar); color: #fff; font-size: 10px; padding: 1px 5px; border-radius: 8px; min-width: 16px; text-align: center }
.session-last { font-size: 12px; color: var(--ink-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.session-chat-panel { flex: 1; min-width: 0; display: flex; flex-direction: column; padding: 0; overflow: hidden; container-type: size }
.session-chat-panel .chat-messages {
  flex: 1; min-height: 0; margin: 0; border: none; border-radius: 0; height: auto; overscroll-behavior: contain;
  --artwork-wash: color-mix(in srgb, var(--paper-3) 38%, transparent);
  background-image: linear-gradient(var(--artwork-wash), var(--artwork-wash)), url('../../assets/images/trade-chat-background.png');
  background-position: center, right 12px bottom 12px;
  background-size: 100% 100%, min(52%, 330px) auto;
  background-repeat: no-repeat;
}
.session-chat-panel .chat-input-row { margin: 0; padding: 8px; border-top: 1px solid var(--rule) }

/* ── 原有样式 ── */
.msg { cursor: pointer; transition: background .15s }
.msg:hover { background: var(--paper-3) }
.msg.active { background: var(--indigo-wash); border-left: 3px solid var(--indigo) }

/* ── 订单平铺卡片：左封面右信息，常态展示全部内容 ── */
.order-card { display: flex; gap: 12px; border: 1px solid var(--rule); border-radius: var(--card-radius); padding: 12px; margin-bottom: 10px; background: #fff; transition: box-shadow .15s }
.order-card:hover { box-shadow: 0 1px 4px rgb(23 30 38 / 6%) }
.order-cover { width: clamp(54px, 24%, 108px); aspect-ratio: 108 / 146; flex-shrink: 0; align-self: flex-start; border-radius: 4px; overflow: hidden; background: linear-gradient(160deg, #e8eef3 0%, #dbe5ed 100%); display: grid; place-items: center; border: 1px solid var(--rule) }
.order-cover img { width: 100%; height: 100%; object-fit: cover }
.order-cover .glyph { font-size: 32px; color: rgb(23 30 38 / .18); font-weight: 600 }
.order-body { flex: 1; min-width: 0; overflow-wrap: anywhere; display: flex; flex-direction: column; gap: 4px }
.order-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap }
.order-top b { font-size: 14px }
.order-meta { font-size: 12.5px; color: var(--ink-2); margin: 0 }
.order-body .order-progress { margin: 8px 0 0 }
.order-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; margin-top: auto; padding-top: 6px; gap: 8px }
.order-foot .cost { font-size: 12px; color: var(--ink-3) }
.order-refresh-note { margin: 0 0 8px; color: var(--muted); font-size: 12px; text-align: right }
.foot-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; min-width: 0; margin: 0; margin-inline-start: auto; padding: 0; border: 0; gap: 8px; align-items: center }
.foot-actions .btn { min-height: 32px; white-space: nowrap }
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
.progress-label { font-size: 12px; color: var(--ink-3); margin-top: 4px; text-align: center }
.progress-step.active .progress-label { color: var(--indigo); font-weight: 500 }

.filter-bar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; flex-wrap: wrap }
.order-roles { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px }
.order-role { min-height: 32px; white-space: nowrap }
.order-role[aria-pressed='true'] { border-color: var(--indigo); color: var(--indigo); background: var(--indigo-wash) }
.filter-select { padding: 4px 8px; border: 1px solid var(--rule-2); border-radius: 4px; font-size: 13px; background: #fff }
.filter-input { padding: 4px 8px; border: 1px solid var(--rule-2); border-radius: 4px; font-size: 13px; background: #fff; width: 140px }

.detail-info { margin-bottom: 16px }
.detail-info p { margin: 4px 0; font-size: 14px; line-height: 1.6 }
.action-bar { display: flex; gap: 8px; margin: 12px 0; flex-wrap: wrap }
.section-title { font-size: 14px; font-weight: 600; margin: 16px 0 8px; color: var(--ink) }

.progress-step.terminated .progress-dot { background: var(--rule) }
.progress-step.terminated .progress-label { color: var(--ink-3); text-decoration: line-through }
.negotiation-bar { display: flex; flex: none; align-items: center; justify-content: center; flex-wrap: wrap; gap: 4px 10px; padding: 6px 10px; background: var(--paper-2); border-bottom: 1px solid var(--rule); text-align: center }
.quote-history { flex: none; border-bottom: 1px solid var(--rule); background: #fff; max-height: 240px; overflow: auto }
.quote-history-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; padding: 7px 12px; border-bottom: 1px solid var(--rule); font-size: 12px }
.quote-history-row:last-child { border-bottom: 0 }
.quote-history-row.latest { background: var(--paper-2) }
.qh-round { font-weight: 700; color: var(--ink) }
.qh-who { color: var(--ink-2) }
.qh-amount { margin-left: auto; font-size: 14px; font-weight: 700; color: var(--ink) }
.qh-meta { color: var(--muted); width: 100% }
.qh-desc { color: var(--ink-2); width: 100% }
.neg-amount { font-size: 18px; font-weight: 700; color: var(--ink); white-space: nowrap }
.neg-source { font-size: 12px }
.neg-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px }
/* 议价栏色调与报价气泡四态同色：卖方报价蓝 / 买方议价橙 / 成交绿 / 拒绝红，无报价（预算）灰 */
.neg-bar-seller { background: var(--indigo-wash) }
.neg-bar-seller .neg-amount, .neg-bar-seller .neg-source { color: var(--indigo) }
.neg-bar-buyer { background: var(--ochre-w) }
.neg-bar-buyer .neg-amount, .neg-bar-buyer .neg-source { color: var(--ochre) }
.neg-bar-accepted { background: var(--bamboo-w) }
.neg-bar-accepted .neg-amount { color: var(--bamboo) }
.neg-bar-rejected { background: var(--cinnabar-w) }
.neg-bar-rejected .neg-amount, .neg-bar-rejected .neg-source { color: var(--cinnabar) }
.neg-deal { font-size: 12px; font-weight: 500; color: var(--bamboo); white-space: nowrap }
.chat-messages { overflow-y: auto; border: 1px solid var(--rule); border-radius: 6px; padding: 12px; margin: 8px 0; background: var(--paper-3); flex: 1 }
.trade-chat-message { display: flex; align-items: flex-start; gap: 8px; margin-bottom: 10px }
.trade-chat-message.me { flex-direction: row-reverse }
.trade-chat-avatar { flex: none; background: var(--indigo-wash); color: var(--indigo); font-weight: 600 }
.chat-bubble { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; max-width: 75% }
.trade-chat-message.me .chat-bubble { align-items: flex-end }
.bubble-name { max-width: 100%; overflow-wrap: anywhere; font-size: 11px; color: var(--ink-3); margin-bottom: 2px }
.bubble-body { display: inline-block; max-width: 100%; padding: 8px 12px; border-radius: 10px 10px 10px 2px; background: #fff; color: var(--ink); border: 1px solid var(--rule); font-size: 13px; line-height: 1.5; word-break: break-word }
.trade-chat-message.me .bubble-body { background: var(--indigo); color: #fff; border: 0; border-radius: 10px 10px 2px 10px }
.quote-sys-msg { text-align: center; padding: 6px 16px; margin: 6px auto; border-radius: 10px; font-size: 12px; max-width: 80%; line-height: 1.5 }
/* 成交订单系统消息卡片：与报价气泡同款居中样式，可点击跳订单 */
.order-sys-msg { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; width: min(100%, 380px); margin: 8px auto; padding: 7px 12px; border: 1px solid var(--rule-2); border-radius: var(--radius); background: var(--bamboo-w); color: var(--bamboo); font-size: 12px; line-height: 1.5; text-align: left }
.order-sys-msg small { display: block; font-size: 11px; color: var(--ink-3); overflow-wrap: anywhere }
.order-sys-msg:hover { box-shadow: 0 1px 4px rgb(40 92 126 / .3) }
.order-card.focus-flash { animation: order-focus 1.6s ease }
@keyframes order-focus { 0%, 60% { border-color: var(--bamboo); box-shadow: 0 0 0 2px rgb(40 92 126 / .4) } 100% { box-shadow: none } }
.recalled-msg { text-align: center; margin: 6px auto; font-size: 11px; color: var(--ink-3) }
.chat-bubble .bubble-actions { display: none; flex-direction: row; justify-content: flex-end; gap: 4px; margin-top: 2px }
.chat-bubble:hover .bubble-actions { display: flex }
.chat-bubble .quote-btn, .chat-bubble .recall-btn { border: 1px solid var(--rule); background: #fff; color: var(--ink-3); border-radius: 2px; font-size: 11px; padding: 1px 8px; cursor: pointer }
.chat-bubble .quote-btn:hover, .chat-bubble .recall-btn:hover { color: var(--indigo); border-color: var(--indigo) }
.bubble-quote { border-left: 2px solid var(--el-text-color-placeholder); background: var(--paper-3); border-radius: 2px; padding: 2px 8px; margin: 2px 0 4px; font-size: 11px; color: var(--ink-3); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.trade-chat-message.me .bubble-quote { border-left-color: rgb(255 255 255 / .7); background: rgb(255 255 255 / .15); color: rgb(255 255 255 / .85) }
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
.chat-composer { position: relative; flex: none; background: var(--paper-2) }
.chat-popover { position: absolute; z-index: 2; inset-block-end: calc(100% + 6px); inset-inline-start: 8px; width: min(420px, calc(100% - 16px)); border: 1px solid var(--rule-2); border-radius: var(--card-radius); background: var(--paper-2); box-shadow: 0 8px 20px rgb(31 58 81 / 12%); overflow: hidden }
.quote-popover { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; inset-inline-start: auto; inset-inline-end: 8px; width: max-content; max-width: calc(100% - 16px); padding: 8px; overflow: visible }
.template-toggle-btn { flex: none; align-self: flex-end; height: 38px; padding: 0 10px; border: 1px solid var(--rule-2); border-radius: var(--radius); background: var(--paper-2); color: var(--ink-2); font-size: 12px; white-space: nowrap }
.template-toggle-btn:hover { border-color: var(--ink-3) }
.template-toggle-btn.active { border-color: var(--indigo); color: var(--indigo); background: rgb(36 78 107 / .08) }
.chat-textarea { flex: 1; min-width: 0; min-height: 38px; max-height: 120px; padding: 8px 10px; border: 1px solid var(--rule-2); border-radius: var(--radius); font-size: 13px; font-family: inherit; line-height: 1.5; resize: none; outline: none; transition: border-color .15s, box-shadow .15s }
.chat-textarea:focus { border-color: var(--indigo); box-shadow: 0 0 0 2px rgb(36 78 107 / .12) }
.send-btn { flex: none; align-self: flex-end; height: 38px; padding: 0 13px; border: none; border-radius: var(--radius); background: var(--indigo); color: #fff; font-size: 13px; cursor: pointer; transition: background .15s, opacity .15s }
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
.cooperation-page .session-layout { min-height: 0; height: max(360px, calc(100dvh - 330px)); }
@media (max-width: 620px) {
  .cooperation-page .session-layout { flex-direction: column; }
  .cooperation-page .session-list-panel { width: 100%; max-height: 124px; border-right: 0; border-bottom: 1px solid var(--rule); }
  .cooperation-page .session-chat-panel { min-height: 0; }
}
.cooperation-page .order-card { background: var(--paper-2); }
</style>
