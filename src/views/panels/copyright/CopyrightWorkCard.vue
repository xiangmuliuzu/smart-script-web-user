<template>
  <article class="copyright-card">
    <div class="cover">
      <img v-if="coverUrl && !coverFailed" :src="coverUrl" alt="" @error="coverFailed = true" />
      <span v-else>{{ title.slice(0, 1) }}</span>
    </div>
    <div class="content">
      <div class="title-row"><h3>{{ title }}</h3><span v-if="status" class="status">{{ status }}</span></div>
      <div class="card-info"><slot /></div>
      <div class="action-trigger">
        <el-popover v-model:visible="open" trigger="click" placement="bottom-end" :width="160" :show-arrow="false" popper-class="copyright-actions-popover">
          <template #reference><button type="button" class="more" :aria-label="title + '的操作'" :aria-expanded="open">···</button></template>
          <div class="actions" @click="closeOnAction"><slot name="actions" /></div>
        </el-popover>
      </div>
    </div>
  </article>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { avatarUrl } from '../../../utils/avatarUrl.js'

const props = defineProps({ title: { type: String, required: true }, cover: String, status: String })
const open = ref(false)
const coverFailed = ref(false)
const coverUrl = computed(() => avatarUrl(props.cover || ''))
watch(coverUrl, () => { coverFailed.value = false })
function closeOnAction(event) {
  if (event.target.closest('button:not(:disabled)')) open.value = false
}
</script>

<style scoped>
.copyright-card { display: grid; grid-template-columns: clamp(62px, 32%, 108px) minmax(0, 1fr); gap: 12px; min-width: 0; padding: 12px; background: color-mix(in srgb, var(--paper-2) 60%, var(--ochre-w)); border: 1px solid var(--rule); border-radius: var(--card-radius); }
.copyright-card:hover, .copyright-card:focus-within { border-color: var(--rule-2); }
.cover { position: relative; display: grid; place-items: center; align-self: start; width: 100%; aspect-ratio: 3 / 4; border-radius: var(--radius); overflow: hidden; background: #e8eef3; color: rgb(36 78 107 / .25); font: 32px var(--serif); }
.cover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.content { min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto 1fr; column-gap: 8px; }
.card-info { grid-area: 2 / 1; align-self: start; overflow-wrap: anywhere; }
.action-trigger { grid-area: 2 / 2; display: flex; align-self: end; }
.content :deep(p) { margin: 4px 0 0; line-height: 1.45; }
.title-row { grid-column: 1 / -1; display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 8px; }
.title-row h3 { margin: 0; font-size: 16px; overflow-wrap: anywhere; }
.status { padding: 1px 7px; border-radius: 999px; color: var(--indigo); background: var(--indigo-wash); font-size: 12px; }
.more { width: 38px; height: 32px; border: 1px solid var(--rule); border-radius: var(--radius); background: transparent; color: var(--ink); font-size: 20px; line-height: 1; cursor: pointer; }
.more:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.actions { display: grid; gap: 6px; }
.actions :deep(button) { justify-content: flex-start; width: 100%; padding: 9px 12px; border: 0; border-radius: var(--radius); background: transparent; color: var(--ink); text-align: left; }
.actions :deep(button:hover:not(:disabled)) { background: var(--indigo-wash); color: var(--indigo); }
</style>
