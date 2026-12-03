<template>
  <div class="work-page detail-page collection-page">
    <div class="detail-top">
      <button type="button" class="back" @click="goCollections">← 视频合集</button>
      <div v-if="work" class="head-actions">
        <button type="button" class="btn" :disabled="!canCreate" @click="generate">生成视频</button>
      </div>
    </div>

    <LoadState v-if="pending" pending />
    <div v-else-if="error" class="collection-error">
      <h1>合集不存在或无权访问</h1>
      <p>请确认剧本编号，或返回视频合集重新进入。</p>
      <button type="button" class="btn" @click="goCollections">返回视频合集</button>
    </div>

    <div v-else-if="work" class="detail-grid">
      <div class="detail-main">
        <section class="hero-card">
          <div class="workhead">
            <div class="wh-cover" :class="{ 'script-cover': !cover }">
              <img v-if="cover" :src="cover" alt="剧本封面" @error="coverFailed = true" />
              <template v-else><span class="script-slip">{{ work.title }}</span><span class="bg-glyph" aria-hidden="true">{{ work.title?.slice(0, 1) }}</span></template>
            </div>
            <div class="wh-body">
              <div class="detail-heading"><h1 class="detail-title">《{{ work.title }}》</h1><span class="tag">视频合集</span></div>
              <p class="work-info">{{ stats.videoCount ?? videos.length }} 条成片 ｜ 已生成 {{ stats.readyCount ?? 0 }} ｜ 已发布 {{ stats.publishedCount ?? 0 }} ｜ 总时长 {{ formatDuration(stats.totalDurationSeconds) }}</p>
              <p class="wh-intro">{{ work.summary || '这部剧本还没有填写简介。' }}</p>
            </div>
          </div>
          <div class="row section-actions">
            <button type="button" class="btn" :disabled="!canCreate" @click="generate">＋ 生成新视频</button>
            <button type="button" class="btn quiet" @click="openWork">查看剧本</button>
            <span class="cost">视频按单个分镜生成；每条视频独立提交审核与发布，合集只做归集。</span>
          </div>
        </section>

        <section class="catalog-card">
          <h2>合集内的视频<small>每条视频来自一个分镜</small><span class="count">{{ videos.length }} 条</span></h2>
          <div v-if="videos.length" class="video-rows">
            <button v-for="video in videos" :key="video.videoId" type="button" class="video-row" @click="openVideo(video)">
              <span class="video-thumb" :class="{ empty: !video.videoUrl && !video.coverUrl }">
                <video v-if="video.videoUrl" :src="video.videoUrl" preload="metadata" muted playsinline aria-hidden="true"></video>
                <img v-else-if="video.coverUrl" :src="avatarUrl(video.coverUrl)" alt="" />
                <span v-else class="thumb-glyph" aria-hidden="true">{{ video.title?.slice(0, 1) }}</span>
              </span>
              <span class="video-copy">
                <span class="video-title">{{ video.title }}</span>
                <span class="video-meta">{{ video.chapterTitle || '未关联章节' }} · {{ formatDuration(video.durationSeconds) }} · 更新于 {{ dateText(video.updateTime).slice(5) }}</span>
                <span class="video-summary">{{ video.summary || '尚未填写简介。' }}</span>
              </span>
              <span class="video-tags">
                <span class="tag" :class="generationStateOf(video.generationStatus).tone">{{ generationStateOf(video.generationStatus).label }}</span>
                <span class="tag" :class="videoStateOf(video.status).tone">{{ videoStateOf(video.status).label }}</span>
              </span>
            </button>
          </div>
          <LoadState v-else empty empty-text="这个合集还没有视频，选择一个分镜生成第一条。">
            <button type="button" class="btn sm" :disabled="!canCreate" @click="generate">生成视频</button>
          </LoadState>
        </section>
      </div>

      <aside class="side-stack">
        <section class="side-card">
          <h3>合集信息</h3>
          <dl class="rows side-rows">
            <div><dt>所属剧本</dt><dd>{{ work.title }}</dd></div>
            <div><dt>成片数量</dt><dd>{{ stats.videoCount ?? videos.length }} 条</dd></div>
            <div><dt>已生成</dt><dd class="ok">{{ stats.readyCount ?? 0 }} 条</dd></div>
            <div><dt>审核中</dt><dd>{{ stats.reviewingCount ?? 0 }} 条</dd></div>
            <div><dt>已发布</dt><dd>{{ stats.publishedCount ?? 0 }} 条</dd></div>
            <div><dt>总时长</dt><dd>{{ formatDuration(stats.totalDurationSeconds) }}</dd></div>
          </dl>
        </section>
      </aside>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { usePortal } from '../../../utils/portal.js'
import { avatarUrl } from '../../../utils/avatarUrl.js'
import { dateText } from '../../../utils/creator.js'
import { formatDuration, generationStateOf, videoStateOf } from '../../../utils/video.js'
import LoadState from '../../../components/LoadState.vue'

const { api, canCreate, handleError } = usePortal()
const route = useRoute()
const router = useRouter()
const work = ref(null)
const videos = ref([])
const stats = ref({})
const pending = ref(true)
const error = ref('')
const coverFailed = ref(false)
const cover = computed(() => (coverFailed.value ? '' : avatarUrl(work.value?.cover)))
function goCollections() { router.push('/works?module=videos') }
function openWork() { if (work.value?.workId) router.push('/works/' + work.value.workId) }
function openVideo(video) { router.push('/works/videos/' + video.videoId) }
function generate() { router.push({ path: '/works/videos/create', query: { workId: work.value?.workId } }) }
async function load() {
  pending.value = true; error.value = ''
  try {
    const detail = await api.value.getVideoCollection(route.params.workId)
    work.value = detail?.work || null
    if (!work.value) throw new Error('合集详情为空')
    videos.value = detail.videos || []
    stats.value = detail.stats || {}
  } catch (failure) {
    error.value = failure.message || '合集不存在或无权访问'
    await handleError(failure)
  } finally { pending.value = false }
}
onMounted(load)
</script>

<style scoped>
.collection-error { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 40px 0; }
.collection-error h1 { margin: 0; font-family: var(--serif); font-size: 24px; }
.collection-error p { margin: 0; color: var(--ink-3); font-size: 13px; }
/* .detail-heading 与 .side-card .rows 只在 Detail.vue 的 scoped 样式里，这里按同一口径补一份。 */
.detail-heading { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; }
.detail-heading > * { min-width: 0; max-width: 100%; }
.side-card .rows { display: grid; gap: 9px; margin: 0; padding: 0; }
.side-card .rows > div { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0; padding: 0 0 8px; border: 0; border-bottom: 1px solid var(--rule); background: none; font-size: 13px; }
.side-card .rows > div:last-child { padding-bottom: 0; border-bottom: 0; }
.side-card .rows dt { color: var(--ink-3); }
.side-card .rows dd { margin: 0; color: var(--ink); text-align: right; font-variant-numeric: tabular-nums; }
.side-card .rows dd.ok { color: var(--bamboo); }
.video-rows { display: flex; flex-direction: column; gap: 10px; }
.video-row { display: grid; grid-template-columns: 128px minmax(0, 1fr) auto; align-items: center; gap: 14px; padding: 10px; border: 1px solid var(--rule); border-radius: 10px; background: var(--paper-2); text-align: left; }
.video-row:hover { border-color: #9ab1c1; box-shadow: 0 6px 16px rgb(31 58 81 / 8%); }
.video-row:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.video-thumb { position: relative; display: grid; place-items: center; aspect-ratio: 16 / 9; border-radius: 6px; overflow: hidden; background: linear-gradient(160deg, #24313d, #101820); }
.video-thumb video, .video-thumb img { width: 100%; height: 100%; object-fit: cover; }
.video-thumb.empty .thumb-glyph { color: rgb(255 255 255 / .45); font-family: var(--serif); font-size: 26px; }
.video-copy { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.video-title { font-family: var(--serif); font-size: 15px; }
.video-meta { font-size: 12px; color: var(--ink-3); }
.video-summary { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 13px; line-height: 1.5; color: var(--ink-2); }
.video-tags { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
@media (max-width: 720px) {
  .video-row { grid-template-columns: 96px minmax(0, 1fr); }
  .video-tags { grid-column: 1 / -1; flex-direction: row; align-items: center; justify-content: flex-start; }
}
</style>
