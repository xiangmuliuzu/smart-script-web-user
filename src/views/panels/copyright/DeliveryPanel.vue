<template>
  <div class="delivery-panel">
    <div class="delivery-filters">
      <label for="delivery-role">交割角色</label>
      <select id="delivery-role" v-model="roleFilter" class="delivery-filter" :disabled="pending" @change="reload">
        <option value="">全部角色</option>
        <option value="seller">我卖出的</option>
        <option value="buyer">我买到的</option>
      </select>
      <label for="delivery-status">交割状态</label>
      <select id="delivery-status" v-model="statusFilter" class="delivery-filter" :disabled="pending" @change="reload">
        <option value="">全部状态</option>
        <option value="pending_upload">待卖方上传</option>
        <option value="pending_confirm">等待买家收货</option>
        <option value="completed">已完成</option>
        <option value="cancelled">已取消</option>
      </select>
    </div>

    <LoadState
      :pending="pending && !list.length"
      :error="loadError"
      :retry="load"
      :empty="!pending && !loadError && !list.length"
      :empty-text="statusFilter || roleFilter ? '没有符合筛选条件的交割记录。' : '暂无交割记录。需走完交易流程并完成付款后，才会在此生成交割单。'"
    />

    <WorkPager v-if="!loadError && list.length" :page="pageNum" :page-count="pageCount" :disabled="pending" label="版权交割" @update:page="loadPage">
      <div class="worklist">
        <CopyrightWorkCard v-for="item in list" :key="item.deliveryId" :title="item.workTitle || ('作品#' + item.workId)" :cover="item.workCover || worksForCovers.find(w => w.workId === item.workId)?.cover" :status="deliveryStatusLabel(item.status)">
          <p class="cost">交割单号：{{ item.deliveryNo || ('#' + item.deliveryId) }}</p>
          <p class="cost">授权类型：{{ deliveryLicenseLabel(item.licenseType) }}</p>
          <p class="cost">金额：{{ moneyYuan(item.amount) }}</p>
          <p class="cost">买方：{{ item.buyerName || item.buyerId || '—' }}</p>
          <p class="cost">卖方：{{ item.sellerName || item.sellerId || '—' }}</p>
          <p class="cost">创建时间：{{ dateText(item.createTime) }}</p>
          <p v-if="deliveryStatusDescription(item.status)" class="status-desc">{{ deliveryStatusDescription(item.status) }}</p>
          <template #actions>
            <button class="btn sm" :class="actionOf(item).primary ? '' : 'quiet'" type="button" @click="openDetail(item.deliveryId)">{{ actionOf(item).label }}</button>
          </template>
        </CopyrightWorkCard>
      </div>
    </WorkPager>

    <PortalLayer v-model="detailVisible" title="交割详情" class="delivery-detail-dialog" modal>
      <LoadState :pending="detailPending" :error="detailError" :retry="() => openDetail(detail?.deliveryId)" />
      <template v-if="detail && !detailPending && !detailError">
        <div class="detail-hero">
          <div class="detail-heading">
            <h3>{{ detail.workTitle || ('作品#' + detail.workId) }}</h3>
            <span class="status-tag" :class="'tone-' + deliveryStatusTone(detail.status)">{{ deliveryStatusLabel(detail.status) }}</span>
          </div>
          <p class="cost">{{ detail.deliveryNo || ('交割#' + detail.deliveryId) }}</p>
          <p v-if="deliveryStatusDescription(detail.status)" class="status-desc">{{ deliveryStatusDescription(detail.status) }}</p>
        </div>

        <ul class="detail-rows">
          <li><span class="k">订单号</span><span class="v muted">{{ detail.orderNo || detail.orderId || '—' }}</span></li>
          <li><span class="k">授权类型</span><span class="v muted">{{ deliveryLicenseLabel(detail.licenseType) }}</span></li>
          <li><span class="k">交易金额</span><span class="v muted">{{ moneyYuan(detail.amount) }}</span></li>
          <li><span class="k">买方</span><span class="v muted">{{ detail.buyerName || detail.buyerId || '—' }}</span></li>
          <li><span class="k">卖方</span><span class="v muted">{{ detail.sellerName || detail.sellerId || '—' }}</span></li>
          <li v-if="detail.contractNo"><span class="k">合同编号</span><span class="v muted">{{ detail.contractNo }}</span></li>
          <li v-if="detail.certNo"><span class="k">版权证书号</span><span class="v muted">{{ detail.certNo }}</span></li>
          <li v-if="detail.remark"><span class="k">备注</span><span class="v muted">{{ detail.remark }}</span></li>
        </ul>

        <section v-if="detailFiles.length" class="block">
          <h4>已提交材料</h4>
          <ul class="file-list">
            <li v-for="(file, index) in detailFiles" :key="index">
              <div>
                <b>{{ file.fileName || '未命名文件' }}</b>
                <p class="cost">{{ deliveryFileTypeLabel(file.fileType) }} · {{ fileSizeText(file.fileSize) }}</p>
              </div>
              <a v-if="file.fileUrl" class="btn quiet sm" :href="mediaUrl(file.fileUrl)" target="_blank" rel="noopener">打开</a>
            </li>
          </ul>
        </section>

        <section v-if="canUpload" class="block">
          <h4>上传交割材料</h4>
          <p class="hint">必须上传作品源文件和授权文档{{ detail.certNo ? '，并上传版权证书' : '' }}，其他材料按实际情况选填。先选类型再选文件，确认无误后提交。</p>
          <div class="upload-chips">
            <button
              v-for="type in DELIVERY_FILE_TYPES"
              :key="type.value"
              class="btn quiet sm"
              type="button"
              :disabled="busy"
              @click="pickFile(type.value)"
            >
              + {{ type.label }}
            </button>
            <input ref="fileInputRef" class="hidden-input" type="file" @change="onFileChosen" />
          </div>
          <ul v-if="pendingFiles.length" class="file-list pending">
            <li v-for="(file, index) in pendingFiles" :key="index">
              <div>
                <b>{{ file.fileName }}</b>
                <p class="cost">{{ deliveryFileTypeLabel(file.fileType) }} · {{ fileSizeText(file.fileSize) }}</p>
              </div>
              <button class="btn ghost sm" type="button" :disabled="busy" @click="removePending(index)">移除</button>
            </li>
          </ul>
          <textarea
            v-model.trim="uploadRemark"
            class="remark"
            rows="2"
            maxlength="200"
            placeholder="备注（选填）"
            :disabled="busy"
          />
        </section>

        <section class="block">
          <h4>交割进度</h4>
          <ol class="timeline">
            <li v-for="(event, index) in timeline" :key="index">
              <span class="time">{{ event.time }}</span>
              <span class="event">{{ event.event }}</span>
            </li>
          </ol>
        </section>

        <div v-if="canUpload || canConfirm" class="action-bar">
          <button v-if="canUpload" class="btn sm" type="button" :disabled="busy" @click="submitUpload">提交交割材料</button>
          <button v-if="canConfirm" class="btn sm" type="button" :disabled="busy" @click="doConfirm">确认收货</button>
        </div>
      </template>
    </PortalLayer>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import PortalLayer from '../../../components/PortalLayer.vue'
import LoadState from '../../../components/LoadState.vue'
import WorkPager from '../../../components/WorkPager.vue'
import CopyrightWorkCard from './CopyrightWorkCard.vue'
import { useCopyrightPage } from './useCopyrightPage.js'
import { usePortal } from '../../../utils/portal.js'
import { dateText, money } from '../../../utils/creator.js'
import { avatarUrl } from '../../../utils/avatarUrl.js'
import {
  DELIVERY_FILE_TYPES,
  deliveryStatusLabel,
  deliveryStatusTone,
  deliveryStatusDescription,
  deliveryFileTypeLabel,
  deliveryLicenseLabel,
  deliveryActionMeta
} from '../../../utils/copyright.js'

const { api, user, handleError } = usePortal()
defineProps({ worksForCovers: { type: Array, default: () => [] } })

const roleFilter = ref('')
const statusFilter = ref('')
const { list, pending, loadError, pageNum, pageCount, loadPage, load, reload } = useCopyrightPage(
  params => api.value.listDeliveries(params),
  () => ({ role: roleFilter.value || undefined, status: statusFilter.value || undefined }),
  handleError
)

const detailVisible = ref(false)
const detail = ref(null)
const detailPending = ref(false)
const detailError = ref('')
const busy = ref(false)

const pendingFiles = ref([])
const uploadRemark = ref('')
const fileInputRef = ref(null)
const pickingType = ref('cert')

const userId = computed(() => Number(user.value?.userId))
const detailFiles = computed(() => Array.isArray(detail.value?.files) ? detail.value.files : [])
const canUpload = computed(() =>
  detail.value
  && Number(detail.value.sellerId) === userId.value
  && detail.value.status === 'pending_upload'
)
const canConfirm = computed(() =>
  detail.value
  && Number(detail.value.buyerId) === userId.value
  && detail.value.status === 'pending_confirm'
)
const timeline = computed(() => {
  const d = detail.value
  if (!d) return []
  const events = [{ time: dateText(d.createTime), event: '交割单已创建' }]
  if (d.uploadTime) events.push({ time: dateText(d.uploadTime), event: '卖方已提交交割材料' })
  if (d.confirmTime) events.push({ time: dateText(d.confirmTime), event: '买方确认收货' })
  if (d.completedTime) events.push({ time: dateText(d.completedTime), event: '交割完成' })
  if (d.status === 'cancelled') events.push({ time: dateText(d.createTime), event: '交割已取消' })
  return events
})

const moneyYuan = value => money(value)
const mediaUrl = raw => avatarUrl(raw) || raw
const actionOf = item => deliveryActionMeta(item, userId.value) || { label: '详情', primary: false }
const fileSizeText = size => {
  const n = Number(size) || 0
  if (n < 1024) return n + ' B'
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'
  return (n / (1024 * 1024)).toFixed(1) + ' MB'
}

async function openDetail(deliveryId) {
  if (!deliveryId) return
  detailVisible.value = true
  detailPending.value = true
  detailError.value = ''
  detail.value = null
  pendingFiles.value = []
  uploadRemark.value = ''
  try {
    const result = await api.value.getDelivery(deliveryId)
    if (!result) throw new Error('交割单不存在或无权限访问')
    detail.value = result
  } catch (failure) {
    detailError.value = failure.message
    await handleError(failure)
  } finally {
    detailPending.value = false
  }
}

async function openByOrder(orderId) {
  if (!orderId) return
  detailVisible.value = true
  detailPending.value = true
  detailError.value = ''
  detail.value = null
  pendingFiles.value = []
  uploadRemark.value = ''
  try {
    const result = await api.value.getDeliveryByOrder(orderId)
    if (!result) throw new Error('该订单暂无交割单')
    detail.value = result
  } catch (failure) {
    detailError.value = failure.message
    await handleError(failure)
  } finally {
    detailPending.value = false
  }
}

function pickFile(fileType) {
  pickingType.value = fileType
  fileInputRef.value?.click()
}

async function onFileChosen(event) {
  const file = event.target?.files?.[0]
  event.target.value = ''
  if (!file) return
  busy.value = true
  try {
    const result = await api.value.upload(file, 'copyright')
    const url = result?.url
    if (!url) throw new Error('文件上传响应缺少地址')
    pendingFiles.value.push({
      fileName: file.name,
      fileType: pickingType.value,
      fileUrl: url,
      fileSize: file.size
    })
    ElMessage.success('已添加：' + file.name)
  } catch (failure) {
    await handleError(failure)
  } finally {
    busy.value = false
  }
}

function removePending(index) {
  pendingFiles.value.splice(index, 1)
}

async function submitUpload() {
  if (!detail.value?.deliveryId) return
  if (!pendingFiles.value.length) {
    ElMessage.warning('请至少上传 1 个文件')
    return
  }
  const submittedTypes = new Set(pendingFiles.value.map(f => f.fileType))
  const missing = []
  if (!submittedTypes.has('source')) missing.push('作品源文件')
  if (!submittedTypes.has('doc')) missing.push('授权文档')
  if (detail.value.certNo && !submittedTypes.has('cert')) missing.push('版权证书')
  if (missing.length) {
    ElMessage.warning('交割材料不完整，还缺少：' + missing.join('、'))
    return
  }
  busy.value = true
  try {
    const updated = await api.value.uploadDelivery(detail.value.deliveryId, {
      files: pendingFiles.value,
      remark: uploadRemark.value || undefined
    })
    detail.value = updated
    pendingFiles.value = []
    uploadRemark.value = ''
    ElMessage.success('交割材料已提交，等待买方确认')
    await load()
  } catch (failure) {
    await handleError(failure)
  } finally {
    busy.value = false
  }
}

async function doConfirm() {
  if (!detail.value?.deliveryId) return
  try {
    await ElMessageBox.confirm('确认已收到交割材料？确认后订单将完成，此操作不可撤销。', '确认收货', { type: 'warning' })
  } catch {
    return
  }
  busy.value = true
  try {
    const updated = await api.value.confirmDelivery(detail.value.deliveryId)
    detail.value = updated
    ElMessage.success('已确认收货，交割完成')
    await load()
  } catch (failure) {
    await handleError(failure)
  } finally {
    busy.value = false
  }
}

defineExpose({ openDetail, openByOrder, reload: load })

onMounted(load)
</script>

<style scoped>
.delivery-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 14px; color: var(--ink-3); font-size: 13px; }
.delivery-filter {
  height: 32px; min-width: 128px; padding: 0 8px;
  border: 1px solid var(--rule-2); border-radius: var(--radius);
  background: var(--paper-2); color: var(--ink); font-size: 13px;
}
.delivery-panel .tbl table { width: 100%; border-collapse: collapse }
.delivery-panel .tbl th, .delivery-panel .tbl td {
  padding: 12px 10px; border-bottom: 1px solid var(--rule);
  text-align: left; vertical-align: top;
}
.delivery-panel .tbl th { font-size: 12px; color: var(--ink-3); font-weight: 500 }
.delivery-panel .tbl .num { font-variant-numeric: tabular-nums; color: var(--ink-2); font-size: 13px }
.delivery-panel .tbl .ops { white-space: nowrap }
.delivery-panel .cost { margin: 4px 0 0; color: var(--ink-3); font-size: 12px }
.delivery-panel .status-desc { margin: 6px 0 0; color: var(--ink-3); font-size: 12px; line-height: 1.45 }

.status-tag { display: inline-block; padding: 1px 8px; border-radius: 10px; font-size: 12px; font-weight: 500 }
.tone-ok { background: var(--bamboo-w); color: var(--bamboo) }
.tone-wait { background: var(--ochre-w); color: var(--ochre) }
.tone-warn { background: var(--ochre-w); color: var(--ochre) }
.tone-off { background: var(--paper-3); color: var(--ink-3) }

:global(.portal-modal.delivery-detail-dialog) {
  background: linear-gradient(145deg, var(--ochre-w) 0%, var(--paper) 52%, var(--paper-2) 100%);
  border-radius: var(--card-radius);
}
:global(.portal-modal.delivery-detail-dialog .el-dialog__header) { background: transparent; border-bottom: 0; }
:global(.portal-modal.delivery-detail-dialog .el-dialog__body) { padding: 0 clamp(14px, 3vw, 22px) 22px; }
.detail-hero, .detail-rows, .block {
  padding: 14px 16px;
  border: 1px solid var(--rule);
  border-radius: var(--card-radius);
  background: rgb(255 255 255 / 72%);
}
.detail-heading { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 10px; }
.detail-heading h3 { margin: 0; font-size: 18px; color: var(--ink); overflow-wrap: anywhere; }
.detail-rows {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 20px;
  margin: 12px 0 0;
  list-style: none;
}
.detail-rows li { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 8px; }
.detail-rows .k { color: var(--ink-3); }
.detail-rows .v { min-width: 0; color: var(--ink); overflow-wrap: anywhere; }
.block { margin-top: 12px; }
.block h4 { margin: 0 0 8px; font-size: 14px; color: var(--ink); font-weight: 600; }
@media (max-width: 620px) { .detail-rows { grid-template-columns: minmax(0, 1fr); } }
.hint { margin: 0 0 10px; font-size: 12.5px; color: var(--ink-3); line-height: 1.5 }
.upload-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px }
.hidden-input { display: none }
.file-list { list-style: none; margin: 0; padding: 0 }
.file-list li {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 0; border-bottom: 1px solid var(--rule);
}
.file-list li:last-child { border-bottom: 0 }
.remark {
  width: 100%; box-sizing: border-box; margin-top: 10px; padding: 8px 10px;
  font: inherit; font-size: 13px; border: 1px solid var(--rule-2);
  border-radius: var(--radius, 4px); resize: vertical;
}
.timeline { margin: 0; padding-left: 18px }
.timeline li { margin: 6px 0; font-size: 13px; color: var(--ink-2) }
.timeline .time { display: inline-block; min-width: 140px; color: var(--ink-3); margin-right: 8px }
.action-bar { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px }
.pager {
  display: flex; align-items: center; justify-content: flex-end; gap: 10px;
  margin-top: 14px;
}
.pager-info { font-size: 12.5px; color: var(--ink-3) }
</style>
