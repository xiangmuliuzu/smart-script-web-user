<template>
  <button type="button" class="workitem collection-card" @click="emit('open', collection)">
    <span class="work-cover" :class="{ 'script-cover': !cover }">
      <img v-if="cover" :src="cover" alt="" @error="coverFailed = true" />
      <template v-else><span class="script-slip">{{ collection.title }}</span><span class="bg-glyph" aria-hidden="true">{{ collection.title?.slice(0, 1) }}</span></template>
      <span class="collection-count">{{ collection.videoCount ?? 0 }} 条成片</span>
    </span>
    <span class="work-copy">
      <span class="work-title"><h3>《{{ collection.title }}》</h3><span class="work-kind">合集</span></span>
      <span class="work-synopsis">{{ collection.summary || '这部剧本还没有填写简介。' }}</span>
      <span class="collection-meta">
        <span>已生成 {{ collection.readyCount ?? 0 }}/{{ collection.videoCount ?? 0 }}</span>
        <span v-if="collection.reviewingCount">审核中 {{ collection.reviewingCount }}</span>
        <span v-if="collection.publishedCount">已发布 {{ collection.publishedCount }}</span>
      </span>
      <span class="work-foot"><span class="work-meta">{{ formatDuration(collection.totalDurationSeconds) }} · 更新于 {{ dateText(collection.updateTime).slice(5) }}</span><span class="btn sm quiet">查看合集</span></span>
    </span>
  </button>
</template>

<script setup>
import { computed, ref } from 'vue'
import { avatarUrl } from '../../../utils/avatarUrl.js'
import { dateText } from '../../../utils/creator.js'
import { formatDuration } from '../../../utils/video.js'

const props = defineProps({ collection: { type: Object, required: true } })
const emit = defineEmits(['open'])
const coverFailed = ref(false)
const cover = computed(() => (coverFailed.value ? '' : avatarUrl(props.collection.cover)))
</script>

<style scoped>
.collection-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 200px;
  padding: 10px;
  border-radius: 12px;
  background: var(--paper-2);
}
.collection-card .work-cover {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  min-height: 0;
  border-radius: 8px;
  overflow: hidden;
}
.collection-card .work-cover img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.collection-count {
  position: absolute;
  right: 8px;
  bottom: 8px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgb(16 24 32 / 72%);
  color: #fff;
  font-size: 11px;
  letter-spacing: .02em;
}
.collection-card .work-copy { display: flex; flex-direction: column; gap: 6px; flex: 1; min-width: 0; padding: 0; }
.collection-card .work-title { display: block; min-width: 0; }
.collection-card .work-title h3 { font-size: 16px; line-height: 1.35; }
.collection-card .work-kind { display: block; font-size: 12px; line-height: 1.35; color: var(--ink-3); }
.collection-card .work-synopsis { margin: 0; -webkit-line-clamp: 2; line-clamp: 2; font-size: 13px; line-height: 1.5; }
.collection-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: var(--ink-3); }
.collection-card .work-foot { margin-top: auto; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 6px; }
.collection-card .work-meta { min-width: 0; font-size: 11px; color: var(--ink-3); }
.collection-card .work-foot .btn { flex: none; padding: 3px 8px; font-size: 12px; }
</style>
