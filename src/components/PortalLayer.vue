<template>
  <section v-if="inline" class="portal-inline" :class="{ 'portal-inline-page': page }"><slot /></section>
  <el-dialog v-else-if="modal" :model-value="modelValue" :title="title" :width="size || (big ? 'min(1040px, 94vw)' : 'min(860px, 92vw)')" class="portal-modal" :class="{ 'portal-modal-big': big }" align-center destroy-on-close :close-on-click-modal="false" :before-close="beforeClose" @update:model-value="$emit('update:modelValue', $event)">
    <slot />
    <template v-if="$slots.footer" #footer><slot name="footer" /></template>
  </el-dialog>
  <el-drawer v-else :model-value="modelValue" :title="title" direction="rtl" :size="size || (wide ? 'min(780px, 96vw)' : 'min(430px, 94vw)')" class="portal-drawer" destroy-on-close :before-close="beforeClose" @update:model-value="$emit('update:modelValue', $event)">
    <template v-if="$slots.header" #header="headerProps"><slot name="header" v-bind="headerProps" /></template>
    <slot />
  </el-drawer>
</template>
<script setup>
// inline：整页模块内嵌渲染（工作台剧本/版权/订单/消息），不再套抽屉或弹窗外壳。
defineProps({ modelValue: Boolean, title: String, modal: Boolean, big: Boolean, wide: Boolean, inline: Boolean, page: Boolean, size: String, beforeClose: Function })
defineEmits(['update:modelValue'])
</script>
