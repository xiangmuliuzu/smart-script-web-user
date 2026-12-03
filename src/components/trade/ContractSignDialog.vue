<template>
  <PortalLayer :model-value="modelValue" title="签署合同" modal big :before-close="close" @update:model-value="v => !v && close()">
    <div class="sign-dialog" v-loading="loading">
      <!-- 合同正文预览：模板走 HTML iframe；上传件走分页 PDF 图 + 拖拽定位层 -->
      <div class="sign-preview">
        <PdfPlacementPad
          v-if="isUploaded && pageImageUrls.length"
          ref="placementPadRef"
          :pages="pageImageUrls"
          :signature-src="signaturePreview"
          :seal-src="sealPreview"
          hint="上传件不支持在线编辑，请将签名/印章拖动到需要的位置后确认签署。"
        />
        <iframe v-else-if="content" class="contract-frame" :srcdoc="content" sandbox="allow-same-origin"></iframe>
        <div v-else class="load-state"><p>{{ loading ? '合同加载中…' : '合同内容不可用' }}</p></div>
      </div>

      <!-- 签署区：手写签名 + 印章（二者择一即可，也可都用） -->
      <div class="sign-area">
        <p class="sign-hint cost">签署后不可撤销，手写签名与印章至少选择一项。</p>

        <div class="sign-block">
          <div class="block-head">
            <b>手写签名</b>
            <button class="btn sm ghost" type="button" @click="clearCanvas">清除</button>
          </div>
          <canvas ref="padEl" class="sign-pad" @pointerdown="onPointerDown" @pointermove="onPointerMove" @pointerup="onPointerUp" @pointerleave="onPointerUp"></canvas>
        </div>

        <div class="sign-block">
          <div class="block-head">
            <b>使用印章</b>
            <span class="cost">{{ approvedSeals.length ? '点击选择，已选：' + (selectedSeal?.sealName || '无') : '暂无审核通过的印章' }}</span>
          </div>
          <div v-if="approvedSeals.length" class="seal-list">
            <div v-for="s in approvedSeals" :key="s.sealId" class="seal-item" :class="{ active: selectedSeal?.sealId === s.sealId }" @click="toggleSeal(s)">
              <img :src="mediaUrl(s.sealImageUrl)" :alt="s.sealName" />
              <span>{{ s.sealName }}</span>
            </div>
          </div>
        </div>

        <div class="sign-actions">
          <span class="cost">{{ roleLabel }}</span>
          <button class="btn" type="button" :disabled="submitting || (!hasSignature && !selectedSeal)" @click="submit">
            {{ submitting ? '签署中…' : '确认签署' }}
          </button>
        </div>
      </div>
    </div>
  </PortalLayer>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import PortalLayer from '../PortalLayer.vue'
import PdfPlacementPad from './PdfPlacementPad.vue'
import { usePortal } from '../../utils/portal.js'
import { avatarUrl, contractHtml } from '../../utils/avatarUrl.js'

const props = defineProps({ modelValue: Boolean, contract: Object, userId: Number })
const emit = defineEmits(['update:modelValue', 'signed', 'content-stale'])
const { api, handleError } = usePortal()

const loading = ref(false)
const submitting = ref(false)
const content = ref('')
const approvedSeals = ref([])
const selectedSeal = ref(null)
const padEl = ref(null)
const hasSignature = ref(false)
const sourceType = ref('template')
const pageImageUrls = ref([])
const signaturePreview = ref('')
const placementPadRef = ref(null)
// 打开弹窗时读到的内容版本：签署按此版本 if-match，对方已改则后端拒绝
const contractVersion = ref(null)

const isUploaded = computed(() => sourceType.value === 'uploaded')
const sealPreview = computed(() => {
  const s = selectedSeal.value
  return s && s.sealImageUrl ? avatarUrl(s.sealImageUrl) : null
})

const contractId = computed(() => Number(props.contract?.contractId) || 0)
const isBuyer = computed(() => Number(props.contract?.buyerId) === props.userId)
const roleLabel = computed(() => (isBuyer.value ? '以买方身份签署' : '以卖方身份签署'))
const mediaUrl = raw => avatarUrl(raw)

let ctx = null
let drawing = false
onBeforeUnmount(() => { ctx = null })

watch(() => props.modelValue, async v => {
  if (!v) return
  content.value = ''
  hasSignature.value = false
  selectedSeal.value = null
  sourceType.value = 'template'
  pageImageUrls.value = []
  signaturePreview.value = ''
  await Promise.all([loadContent(), loadSeals()])
  await nextTick()
  initCanvas()
})

async function loadContent() {
  loading.value = true
  try {
    const detail = await api.value.getContractByOrder(props.contract.orderId)
    sourceType.value = detail?.sourceType || 'template'
    pageImageUrls.value = Array.isArray(detail?.pageImageUrls) ? detail.pageImageUrls : []
    content.value = contractHtml(detail?.content)
    contractVersion.value = detail?.contentVersion ?? null
  } catch (e) {
    await handleError(e)
  } finally {
    loading.value = false
  }
}

async function loadSeals() {
  try {
    const seals = await api.value.listMySeals()
    approvedSeals.value = seals.filter(s => s.reviewStatus === 'approved' && s.sealStatus === 'enabled')
  } catch {
    approvedSeals.value = []
  }
}

function initCanvas() {
  const canvas = padEl.value
  if (!canvas) return
  const ratio = window.devicePixelRatio || 1
  const rect = canvas.getBoundingClientRect()
  canvas.width = rect.width * ratio
  canvas.height = rect.height * ratio
  ctx = canvas.getContext('2d')
  ctx.scale(ratio, ratio)
  ctx.lineWidth = 2.4
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#171e26'
  hasSignature.value = false
}

function pointOf(e) {
  const rect = padEl.value.getBoundingClientRect()
  return { x: e.clientX - rect.left, y: e.clientY - rect.top }
}
function onPointerDown(e) {
  if (!ctx) return
  drawing = true
  const p = pointOf(e)
  ctx.beginPath()
  ctx.moveTo(p.x, p.y)
}
function onPointerMove(e) {
  if (!drawing || !ctx) return
  const p = pointOf(e)
  ctx.lineTo(p.x, p.y)
  ctx.stroke()
  hasSignature.value = true
}
function onPointerUp() {
  drawing = false
  // 上传件需要实时把签名笔迹导出为预览图交给定位层展示/落位
  if (isUploaded.value && hasSignature.value && padEl.value) {
    try {
      signaturePreview.value = padEl.value.toDataURL('image/png')
    } catch {
      signaturePreview.value = ''
    }
  }
}

function clearCanvas() {
  const canvas = padEl.value
  if (!canvas || !ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  hasSignature.value = false
  signaturePreview.value = ''
}

function toggleSeal(seal) {
  selectedSeal.value = selectedSeal.value?.sealId === seal.sealId ? null : seal
}

/** 画布导出 PNG Blob；无笔迹返回 null。 */
function signatureBlob() {
  return new Promise(resolve => {
    if (!hasSignature.value || !padEl.value) return resolve(null)
    padEl.value.toBlob(blob => resolve(blob), 'image/png')
  })
}

/** 下载印章图片为 Blob：走静态资源归一化地址，不经业务鉴权头。 */
async function sealBlob(seal) {
  if (!seal?.sealImageUrl) return null
  try {
    const resp = await fetch(avatarUrl(seal.sealImageUrl))
    if (!resp.ok) return null
    const blob = await resp.blob()
    if (!blob.type.startsWith('image/')) return null
    return blob
  } catch {
    return null
  }
}

async function submit() {
  if (submitting.value) return
  submitting.value = true
  try {
    const form = new FormData()
    const sign = await signatureBlob()
    if (sign) form.append('signatureImage', sign, `signature_${Date.now()}.png`)
    const seal = selectedSeal.value ? await sealBlob(selectedSeal.value) : null
    if (seal) form.append('sealImage', seal, `seal_${Date.now()}.png`)
    if (!form.has('signatureImage') && !form.has('sealImage')) {
      ElMessage.warning('手写签名或印章至少选择一项')
      return
    }
    if (isUploaded.value) {
      const placements = placementPadRef.value?.getPlacements?.() || []
      if (!placements.length) {
        ElMessage.warning('请将签名或印章拖动到合同页面后再签署')
        return
      }
      form.append('placements', JSON.stringify(placements))
    }
    if (contractVersion.value != null) form.append('expectedVersion', String(contractVersion.value))
    await api.value.signContract(contractId.value, form)
    ElMessage.success('签署成功')
    emit('signed')
    close()
  } catch (e) {
    if (e?.message && e.message.includes('已被对方修改')) {
      // 所见非所签：关闭弹窗请父级刷新，让用户重看最新内容再签
      ElMessageBox.alert('对方已修改合同条款，你看到的不是最新版本。请重新查看合同后再签署。', '合同内容有更新', { confirmButtonText: '我知道了' }).catch(() => {})
      emit('content-stale')
      close()
    } else {
      // 后端业务错误（如实名未完成、重复签署）直接展示 message
      ElMessage.error(e.message || '签署失败')
    }
  } finally {
    submitting.value = false
  }
}

function close() {
  emit('update:modelValue', false)
}
</script>

<style scoped>
.sign-dialog { display: flex; flex-direction: column; gap: 12px }
.sign-preview { border: 1px solid var(--rule); border-radius: 6px; overflow: hidden; background: #fff }
.contract-frame { width: 100%; height: 320px; border: 0; display: block }
.sign-area { border: 1px solid var(--rule); border-radius: 6px; padding: 12px; background: var(--paper-3) }
.sign-hint { margin: 0 0 10px; font-size: 12px }
.sign-block { margin-bottom: 12px }
.block-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px }
.block-head b { font-size: 13px }
.block-head .cost { font-size: 12px }
.sign-pad { width: 100%; height: 140px; background: #fff; border: 1px dashed var(--rule-2); border-radius: 6px; touch-action: none; cursor: crosshair }
.seal-list { display: flex; gap: 10px; flex-wrap: wrap }
.seal-item { width: 92px; border: 1px solid var(--rule); border-radius: 6px; padding: 6px; text-align: center; cursor: pointer; background: #fff; transition: border-color .15s }
.seal-item:hover { border-color: var(--indigo) }
.seal-item.active { border-color: var(--cinnabar); box-shadow: 0 0 0 2px var(--cinnabar-w) }
.seal-item img { width: 56px; height: 56px; object-fit: contain; display: block; margin: 0 auto 4px }
.seal-item span { font-size: 12px; color: var(--ink-2); display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.sign-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px }
.sign-actions .cost { font-size: 12px }
</style>
