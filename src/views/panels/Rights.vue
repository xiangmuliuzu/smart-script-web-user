<template>
  <PortalLayer v-model="visible" :inline="embedded" :page="embedded" class="rights-panel" :title="pageTitle" :wide="!embedded">
    <!-- 整页模式：工作台「版权 / 收益」模块，统一直页骨架 + 分类 Tab + 工具栏插槽 -->
    <div v-if="embedded" class="work-page rights-page">
      <header class="page-head filter-page-head">
        <div class="page-head-copy">
          <p class="page-kicker">{{ mode === 'finance' ? '交易 · 收益' : '交易 · 版权' }}</p>
          <h1>{{ mode === 'finance' ? '收益' : '版权' }}</h1>
          <p class="page-note">{{ pageNote }}</p>
        </div>
        <div ref="toolbar" class="rights-toolbar rights-toolbar-page"></div>
      </header>
      <div class="rights-header rights-header-page">
        <PortalTabs v-model="tab" :items="tabs" label="版权与收益分类" />
      </div>
      <div class="panel-content">
        <KeepAlive :max="6">
          <ApplyPanel v-if="tab === 'apply'" ref="applyPanelRef" :works-for-covers="works" @open-cert="openCert" />
          <AssetsPanel v-else-if="tab === 'assets'" :works-for-covers="works" />
          <CertPanel v-else-if="tab === 'certs'" ref="certPanelRef" :works-for-covers="works" />
          <DeliveryPanel v-else-if="tab === 'delivery'" ref="deliveryPanelRef" :works-for-covers="works" />
          <SettlePanel v-else-if="tab === 'settle' || tab === 'bills'" :view="tab" />
          <WithdrawPanel v-else-if="tab === 'withdraw'" />
        </KeepAlive>
      </div>
    </div>
    <!-- 抽屉模式：首页等入口沿用原有「版权与收益」抽屉 -->
    <template v-else>
      <div class="rights-header rights-header-drawer">
        <PortalTabs v-model="tab" :items="tabs" drawer label="版权与收益分类" />
        <div ref="toolbar" class="rights-toolbar"></div>
      </div>
      <div class="panel-content">
        <KeepAlive :max="6">
          <ApplyPanel v-if="tab === 'apply'" ref="applyPanelRef" :works-for-covers="works" @open-cert="openCert" />
          <AssetsPanel v-else-if="tab === 'assets'" :works-for-covers="works" />
          <CertPanel v-else-if="tab === 'certs'" ref="certPanelRef" :works-for-covers="works" />
          <DeliveryPanel v-else-if="tab === 'delivery'" ref="deliveryPanelRef" :works-for-covers="works" />
          <SettlePanel v-else-if="tab === 'settle' || tab === 'bills'" :view="tab" />
          <WithdrawPanel v-else-if="tab === 'withdraw'" />
        </KeepAlive>
      </div>
    </template>
  </PortalLayer>
</template>
<script setup>
import { computed, defineAsyncComponent, nextTick, provide, ref, watch } from 'vue'
import PortalLayer from '../../components/PortalLayer.vue'
import PortalTabs from '../../components/PortalTabs.vue'
const ApplyPanel = defineAsyncComponent(() => import('./copyright/ApplyPanel.vue'))
const AssetsPanel = defineAsyncComponent(() => import('./copyright/AssetsPanel.vue'))
const CertPanel = defineAsyncComponent(() => import('./copyright/CertPanel.vue'))
const DeliveryPanel = defineAsyncComponent(() => import('./copyright/DeliveryPanel.vue'))
const SettlePanel = defineAsyncComponent(() => import('./finance/SettlePanel.vue'))
const WithdrawPanel = defineAsyncComponent(() => import('./finance/WithdrawPanel.vue'))

const props = defineProps({
  modelValue: Boolean,
  initialTab: String,
  // embedded=整页内嵌；mode=copyright|finance 决定整页模块展示哪组分类，抽屉模式不传 mode。
  embedded: Boolean,
  mode: { type: String, default: '' },
  works: { type: Array, default: () => [] }
})
const emit = defineEmits(['update:modelValue'])
const visible = computed({ get: () => props.modelValue, set: value => emit('update:modelValue', value) })
const COPYRIGHT_TABS = [
  { value: 'apply', label: '版权申请' },
  { value: 'assets', label: '版权资产' },
  { value: 'certs', label: '电子证书' },
  { value: 'delivery', label: '版权交割' }
]
const FINANCE_TABS = [
  { value: 'settle', label: '待结算' },
  { value: 'bills', label: '收益明细' },
  { value: 'withdraw', label: '提现' }
]
const ALL_TABS = [...COPYRIGHT_TABS, ...FINANCE_TABS]
const tabs = computed(() => props.mode === 'finance' ? FINANCE_TABS : props.mode === 'copyright' ? COPYRIGHT_TABS : ALL_TABS)
const pageTitle = computed(() => props.mode === 'finance' ? '收益' : props.mode === 'copyright' ? '版权' : '版权与收益')
const pageNote = computed(() => props.mode === 'finance'
  ? '查看待结算款项、收益明细和提现记录。验收通过的款项会进入待结算。'
  : '发起作品版权登记、管理版权资产与电子证书，并跟进订单交割进度。')
const tab = ref(props.initialTab || tabs.value[0].value)
const toolbar = ref(null)
provide('rightsToolbar', toolbar)
provide('rightsToolbarInHeader', computed(() => props.embedded))
const applyPanelRef = ref(null)
const certPanelRef = ref(null)
const deliveryPanelRef = ref(null)
watch(() => props.initialTab, value => { if (value && tabs.value.some(item => item.value === value)) tab.value = value })
watch(tabs, () => { if (!tabs.value.some(item => item.value === tab.value)) tab.value = tabs.value[0].value })

// 子面板 v-if 切换后可能尚未挂载：先记 pending，ref 就绪再消费。
const pendingApplyId = ref(null)
const pendingCertId = ref(null)
const pendingDeliveryOrderId = ref(null)

async function openCert(certId) {
  if (!certId) return
  pendingCertId.value = certId
  tab.value = 'certs'
  await nextTick()
  if (certPanelRef.value?.openById) {
    const id = pendingCertId.value
    pendingCertId.value = null
    await certPanelRef.value.openById(id)
  }
}

async function openApplyById(applyId) {
  if (!applyId) return
  pendingApplyId.value = applyId
  tab.value = 'apply'
  await nextTick()
  if (applyPanelRef.value?.openById) {
    const id = pendingApplyId.value
    pendingApplyId.value = null
    await applyPanelRef.value.openById(id)
  }
}

async function openDeliveryByOrder(orderId) {
  if (!orderId) return
  pendingDeliveryOrderId.value = orderId
  tab.value = 'delivery'
  await nextTick()
  if (deliveryPanelRef.value?.openByOrder) {
    const id = pendingDeliveryOrderId.value
    pendingDeliveryOrderId.value = null
    await deliveryPanelRef.value.openByOrder(id)
  }
}

watch(applyPanelRef, async panel => {
  if (!panel?.openById || !pendingApplyId.value) return
  const id = pendingApplyId.value
  pendingApplyId.value = null
  await panel.openById(id)
})
watch(certPanelRef, async panel => {
  if (!panel?.openById || !pendingCertId.value) return
  const id = pendingCertId.value
  pendingCertId.value = null
  await panel.openById(id)
})
watch(deliveryPanelRef, async panel => {
  if (!panel?.openByOrder || !pendingDeliveryOrderId.value) return
  const id = pendingDeliveryOrderId.value
  pendingDeliveryOrderId.value = null
  await panel.openByOrder(id)
})

defineExpose({ openDeliveryByOrder, openApplyById, openCert })
</script>

<style scoped>
.rights-header { display: flex; flex-wrap: wrap; align-items: center; gap: 0 18px; border-bottom: 1px solid var(--rule); }
.rights-header > :is(.tabs, .dtabs) { flex: none; max-width: 100%; margin: 0; border-bottom: 0; }
.rights-header-drawer .rights-toolbar { flex: 1 1 385px; min-width: 0; padding-inline: 20px; }
.rights-header + .panel-content { padding-top: 14px; }
.rights-toolbar-page { container-type: inline-size; min-width: 0; }
.rights-header-page { justify-content: center; margin-bottom: 22px; }
.rights-header-page > :deep(.tabs) { border-bottom: 2px solid var(--rule); }
.rights-header-page > :deep(.tabs) button { padding: 10px 0; }
.rights-header-page > :deep(.tabs) button[aria-selected="true"] { border-bottom: 2px solid var(--indigo); margin-bottom: -2px; }
.rights-page > .panel-content { padding: 0; }
</style>
