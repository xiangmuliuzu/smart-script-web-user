<template>
  <div class="work-page videos-page">
    <header class="page-head filter-page-head">
      <div class="page-head-copy">
        <p class="page-kicker">创作 · 视频</p>
        <h1>视频合集</h1>
        <p class="page-note">同一部剧本的成片归入一个合集。每条视频由一个分镜单独生成，或直接上传成片，单独审核，合集只做归集展示。</p>
      </div>
      <div class="head-actions">
        <RightsFilters inline default-open>
          <form class="toolbar video-filter-form" role="search" @submit.prevent>
            <div class="video-filter-options">
              <div class="field"><select v-model="status" aria-label="合集状态"><option v-for="option in statusOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></div>
              <button type="button" class="btn quiet sm" @click="resetFilters">重置</button>
            </div>
            <div class="field search-field"><input v-model="keyword" type="search" placeholder="合集名称或剧本名称" aria-label="搜索合集" /></div>
          </form>
        </RightsFilters>
        <NewVideoMenu :can-create="canCreate" />
      </div>
    </header>

    <div class="stats" role="group" aria-label="视频统计">
      <div v-for="item in statsItems" :key="item.key" class="stat">
        <span class="k">{{ item.label }}</span>
        <span class="n">{{ item.value }}<small v-if="item.unit"> 部</small></span>
      </div>
    </div>

    <div v-if="!canCreate" class="note info capability-note">实名认证通过后即可生成并提交视频。<button class="text-button" @click="openPanel('account', 'profile')">查看个人资料 →</button></div>
    <LoadState :pending="pending" :error="error" :retry="load" />
    <WorkPager v-if="!pending && !error" v-model:page="page" :page-count="pageCount" label="视频合集">
      <div class="worklist">
        <CollectionCard v-for="collection in pageCollections" :key="collection.workId" :collection="collection" @open="openCollection" />
        <LoadState v-if="!filtered.length" class="grid-empty" empty :empty-text="collections.length ? '没有找到符合当前筛选的合集' : '还没有成片，选择一部剧本的分镜生成第一条视频。'">
          <button v-if="collections.length && (keyword || status)" class="btn sm quiet" type="button" @click="resetFilters">清除筛选</button>
          <template v-else-if="!collections.length && canCreate">
            <NewVideoMenu small :can-create="canCreate" />
          </template>
        </LoadState>
      </div>
    </WorkPager>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { usePortal } from '../../utils/portal.js'
import { formatDuration } from '../../utils/video.js'
import LoadState from '../../components/LoadState.vue'
import WorkPager from '../../components/WorkPager.vue'
import { useWorkPageSize } from '../../utils/workPageSize.js'
import RightsFilters from '../panels/RightsFilters.vue'
import CollectionCard from './videos/CollectionCard.vue'
import NewVideoMenu from './videos/NewVideoMenu.vue'

const { api, canCreate, openPanel, handleError } = usePortal()
const router = useRouter()
const collections = ref([])
const stats = ref({})
const pending = ref(true)
const error = ref('')
const keyword = ref('')
const status = ref('')
const pageSize = useWorkPageSize()
const page = ref(1)
const statusOptions = [
  { value: '', label: '全部合集' },
  { value: 'producing', label: '制作中' },
  { value: 'reviewing', label: '审核中' },
  { value: 'finished', label: '已成片' }
]
const statsItems = computed(() => [
  { key: 'finished', label: '已发布', value: stats.value.finishedCount ?? 0, unit: true },
  { key: 'producing', label: '制作中', value: stats.value.producingCount ?? 0, unit: true },
  { key: 'reviewing', label: '待审核', value: stats.value.reviewingCount ?? 0, unit: true },
  { key: 'duration', label: '总时长', value: formatDuration(stats.value.totalDurationSeconds), unit: false }
])
const filtered = computed(() => {
  const query = keyword.value.trim()
  return collections.value.filter(collection => {
    const inText = !query || (collection.title || '').includes(query) || (collection.summary || '').includes(query)
    const inStatus = !status.value
      || (status.value === 'reviewing' && (collection.reviewingCount ?? 0) > 0)
      || (status.value === 'finished' && (collection.publishedCount ?? 0) > 0)
      || (status.value === 'producing' && (collection.readyCount ?? 0) < (collection.videoCount ?? 0))
    return inText && inStatus
  })
})
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / pageSize.value)))
const pageCollections = computed(() => {
  const start = Math.max(0, (page.value - 1) * pageSize.value)
  return filtered.value.slice(start, start + pageSize.value)
})
function resetFilters() { keyword.value = ''; status.value = ''; page.value = 1 }
function openCollection(collection) { router.push('/works/videos/collection/' + collection.workId) }
watch([keyword, status, pageSize], () => { page.value = 1 })
watch(pageCount, count => { page.value = Math.min(page.value, count) })
async function load() {
  pending.value = true; error.value = ''
  try {
    const [rows, totals] = await Promise.all([api.value.listVideoCollections(), api.value.getVideoStats()])
    collections.value = rows
    stats.value = totals || {}
  } catch (failure) { error.value = failure.message || '视频合集加载失败'; await handleError(failure) }
  finally { pending.value = false }
}
onMounted(load)
</script>

<style scoped>
.videos-page .stats { border-radius: var(--radius); overflow: hidden; }
.videos-page .stat:first-child { padding-left: 22px; }
.videos-page .filter-page-head { --header-tools-width: 560px; }
.videos-page .head-actions { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 12px; min-width: 0; container-type: inline-size; --filter-side-space: 130px; }
.videos-page .head-actions > .btn { white-space: nowrap; }
.videos-page .head-actions :deep(.rights-filters.rights-filters) { flex: 1 1 auto; }
.videos-page .head-actions :deep(.filter-reveal.filter-reveal) { flex: 1 1 auto; width: 100%; }
.videos-page .head-actions :deep(.filter-fields.filter-fields) { width: 100%; max-width: 100%; box-sizing: border-box; }
.video-filter-form { display: grid; gap: 8px; width: 100%; max-width: 400px; min-width: 0; margin: 0 0 0 auto; }
.video-filter-options { display: grid; grid-template-columns: minmax(0, 120px) auto; justify-content: end; align-items: center; gap: 8px; }
.video-filter-form .field { min-width: 0; }
.video-filter-form .field > :is(input, select) { height: 32px; margin: 0; padding-inline: 8px; }
.video-filter-options .btn { height: 32px; white-space: nowrap; }
.worklist {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-auto-rows: 1fr;
  gap: 16px;
  margin: 0;
}
.grid-empty { grid-column: 1 / -1; align-self: start; }
@media (max-width: 1180px) {
  .videos-page .head-actions { align-items: start; }
  .worklist { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .worklist { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 360px) {
  .video-filter-options { grid-template-columns: minmax(0, 1fr) auto; }
}
</style>
