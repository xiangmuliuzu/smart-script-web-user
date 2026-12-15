<template>
  <div class="work-page detail-page video-detail-page">
    <div class="detail-top">
      <button type="button" class="back" @click="goCollection">← 视频合集</button>
    </div>

    <LoadState v-if="pending" pending />
    <div v-else-if="error" class="video-error">
      <h1>视频不存在或无权访问</h1>
      <p>请确认视频编号，或返回视频合集重新进入。</p>
      <button type="button" class="btn" @click="goVideos">返回视频合集</button>
    </div>

    <div v-else-if="video" class="detail-grid">
      <div class="detail-main">
        <section class="hero-card">
          <div class="video-head">
            <div class="detail-heading">
              <h1 class="detail-title">《{{ video.title }}》</h1>
              <span class="tag detail-status" :class="state.tone">{{ state.label }}</span>
              <span class="tag detail-status" :class="generation.tone">{{ generation.label }}</span>
            </div>
            <p class="video-sub">{{ video.workTitle ? '所属剧本 · ' + video.workTitle : '未关联剧本' }} · {{ sourceLabel }} · {{ formatDuration(video.durationSeconds) }}</p>
            <p class="video-summary">{{ video.summary || '暂无简介' }}</p>
          </div>
          <div class="row section-actions video-actions">
            <template v-if="['draft', 'revision', 'rejected'].includes(video.status)">
              <button type="button" class="btn" :disabled="!!acting || !playable" :title="playable ? '' : '视频生成完成后才能提交审核'" @click="submit">{{ acting === 'submit' ? '提交中…' : '提交审核' }}</button>
              <button v-if="canRegenerate" type="button" class="btn quiet" :disabled="!!acting" @click="sync">{{ acting === 'sync' ? '重新生成中…' : '重新生成' }}</button>
            </template>
            <template v-else-if="video.status === 'reviewing'">
              <button type="button" class="btn quiet" disabled>审核中</button>
            </template>
            <template v-else-if="video.status === 'approved'">
              <button type="button" class="btn" :disabled="!!acting" @click="publish">{{ acting === 'publish' ? '发布中…' : '发布' }}</button>
            </template>
            <template v-else-if="video.status === 'published'">
              <button type="button" class="btn quiet" :disabled="!!acting" @click="offline">{{ acting === 'offline' ? '下架中…' : '下架' }}</button>
            </template>
            <template v-else-if="video.status === 'offline'">
              <button type="button" class="btn" :disabled="!!acting" @click="publish">{{ acting === 'publish' ? '发布中…' : '重新发布' }}</button>
              <button v-if="canRegenerate" type="button" class="btn quiet" :disabled="!!acting" @click="sync">{{ acting === 'sync' ? '重新生成中…' : '重新生成' }}</button>
            </template>
            <button v-if="removable" type="button" class="btn quiet video-delete" :disabled="!!acting" @click="remove">{{ acting === 'delete' ? '删除中…' : '删除视频' }}</button>
            <span class="cost">{{ costNote }}</span>
          </div>
        </section>

        <section class="catalog-card player-card">
          <div v-if="playable" class="video-player">
            <video :src="mediaUrl(video.videoUrl)" controls preload="metadata" playsinline></video>
          </div>
          <div v-else class="generation-panel" :data-tone="generation.tone">
            <span class="tag" :class="generation.tone">{{ generation.label }}</span>
            <p class="generation-note">{{ generationNote }}</p>
            <p v-if="video.generationError" class="generation-error" role="alert">{{ video.generationError }}</p>
            <div class="generation-actions">
              <button type="button" class="btn quiet sm" :disabled="!!acting" @click="refresh">刷新状态</button>
              <button v-if="canRegenerate" type="button" class="btn sm" :disabled="!!acting" @click="sync">{{ acting === 'sync' ? '重新生成中…' : '重新生成' }}</button>
            </div>
          </div>
        </section>

        <section class="catalog-card">
          <h2>{{ isUpload || isPrompt ? '来源' : '来源分镜' }}<small>{{ isPrompt ? '由提示词自由创作，不关联剧本与分镜' : isUpload ? (video.chapterTitle ? '本地上传的成片，已关联章节' : '本地上传的成片，没有关联分镜') : '这条视频由该分镜生成' }}</small></h2>
          <p v-if="isPrompt" class="storyboard-meta">这条视频只按创作提示词生成，不使用剧本章节、分镜和人物资产；审核与发布和其他视频一样处理。</p>
          <p v-else-if="isUpload" class="storyboard-meta">{{ video.chapterTitle ? `该视频是创作者上传的本地文件，关联剧本章节「${video.chapterTitle}」；审核与发布和生成视频一样处理。` : '该视频是创作者上传的本地文件，直接归入这个剧本的视频合集；审核与发布和生成视频一样处理。' }}</p>
          <template v-else-if="storyboard">
            <p class="storyboard-meta">{{ storyboard.chapterTitle || '未命名分镜' }} · {{ words(storyboard.wordCount) }} · {{ storyboardStatus(storyboard.status) }}</p>
            <p v-if="video.shotNo" class="storyboard-meta">关联镜头 {{ video.shotNo }}<template v-if="video.shotText">：{{ video.shotText }}</template></p>
            <article class="storyboard-item">
              <p v-for="(line, index) in storyboardLines" :key="index">{{ line }}</p>
            </article>
          </template>
          <LoadState v-else empty empty-text="来源分镜已删除，无法查看正文；视频仍可审核与发布。" />
        </section>
      </div>

      <aside class="side-stack video-info-rail">
        <section v-if="reviewNote" class="side-card"><div class="note bad">{{ reviewNote }}</div></section>

        <section class="side-card">
          <h3>视频信息</h3>
          <dl class="rows side-rows">
            <div><dt>编号</dt><dd>{{ video.videoNo || '—' }}</dd></div>
            <div><dt>生成状态</dt><dd :class="generation.tone">{{ generation.label }}</dd></div>
            <div><dt>审核状态</dt><dd :class="state.tone">{{ state.label }}</dd></div>
            <div><dt>时长</dt><dd>{{ formatDuration(video.durationSeconds) }}</dd></div>
            <div><dt>来源</dt><dd>{{ isPrompt ? '提示词创作' : isUpload ? '本地上传' : 'AI 生成' }}</dd></div>
            <div><dt>关联章节</dt><dd>{{ video.chapterTitle || '—' }}</dd></div>
            <div v-if="video.shotNo"><dt>关联镜头</dt><dd>镜头 {{ video.shotNo }}</dd></div>
            <div><dt>所属剧本</dt><dd><button v-if="video.workId" type="button" class="text-button" @click="openWork">《{{ video.workTitle }}》</button><span v-else>未关联</span></dd></div>
            <div><dt>所属合集</dt><dd><button v-if="video.workId" type="button" class="text-button" @click="goCollection">查看合集（{{ collection.videoCount ?? 1 }} 条）</button><span v-else>—</span></dd></div>
            <div><dt>创建时间</dt><dd>{{ dateText(video.createTime) }}</dd></div>
            <div><dt>更新时间</dt><dd>{{ dateText(video.updateTime) }}</dd></div>
          </dl>
        </section>

        <section class="side-card">
          <h3>版本记录</h3>
          <ol v-if="versions.length" class="version-list">
            <li v-for="version in versions" :key="version.versionId" :data-current="String(version.versionId) === String(video.currentVersionId)">
              <span class="version-head"><b>v{{ version.versionNo }}</b><span v-if="String(version.versionId) === String(video.currentVersionId)" class="tag ok">当前</span></span>
              <span class="version-note">{{ version.note || '分镜快照' }}</span>
              <time>{{ dateText(version.createdAt) }}</time>
            </li>
          </ol>
          <p v-else class="asset-empty">还没有版本记录。</p>
        </section>
      </aside>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { usePortal } from '../../../utils/portal.js'
import { mediaUrl } from '../../../utils/avatarUrl.js'
import { dateText, words } from '../../../utils/creator.js'
import { documentText } from '../../../utils/document.js'
import { formatDuration, generationStateOf, videoStateOf } from '../../../utils/video.js'
import LoadState from '../../../components/LoadState.vue'

const { api, goWorksModule, handleError } = usePortal()
const route = useRoute()
const router = useRouter()
const video = ref(null)
const storyboard = ref(null)
const collection = ref({})
const versions = ref([])
const reviews = ref([])
const pending = ref(true)
const error = ref('')
const acting = ref('')
const state = computed(() => videoStateOf(video.value?.status))
const generation = computed(() => generationStateOf(video.value?.generationStatus))
const playable = computed(() => video.value?.generationStatus === 'succeeded' && !!video.value?.videoUrl)
const isPrompt = computed(() => !!video.value && !video.value.sourceStoryboardId && versions.value.some(version => version.note === '按提示词创作'))
const isUpload = computed(() => !!video.value && !video.value.sourceStoryboardId && !isPrompt.value)
const sourceLabel = computed(() => isPrompt.value
  ? '提示词创作'
  : isUpload.value
    ? (video.value?.chapterTitle ? '本地上传 · ' + video.value.chapterTitle : '本地上传')
    : (video.value?.chapterTitle || '来源分镜'))
const canRegenerate = computed(() => !!video.value?.sourceStoryboardId && ['draft', 'revision', 'rejected', 'offline'].includes(video.value?.status))
// 审核中 / 已发布的视频不允许删除，与合集页的删除口径一致。
const removable = computed(() => !!video.value && !['reviewing', 'published'].includes(video.value.status))
const generationNote = computed(() => {
  const status = video.value?.generationStatus
  if (status === 'succeeded') return '生成已完成，但还没有拿到可播放的视频地址，请刷新状态。'
  if (status === 'failed') return '生成失败，可重新生成；失败原因见下方。'
  return '生成任务在后台进行，完成后视频会出现在这里，可以稍后刷新查看。'
})
const costNote = computed(() => {
  const status = video.value?.status
  if (isUpload.value) {
    return ({
      draft: playable.value ? '本地上传的成片，可提交平台审核。' : '视频文件还没准备好，请刷新后重试。',
      revision: '按审核意见调整成片后重新上传，再提交审核。',
      rejected: '按审核意见调整成片后重新上传，再提交审核。',
      reviewing: '审核期间不能替换视频，请等待平台审核结果。',
      approved: '审核已通过，发布后才对读者可见。',
      published: '已发布；下架后读者将不可见，可随时重新发布。',
      offline: '已下架；可直接重新发布。'
    })[status] || ''
  }
  return ({
    draft: playable.value ? '视频生成完成，可提交平台审核。' : '视频还没生成完成，完成后才能提交审核。',
    revision: '按审核意见调整分镜后，重新生成并提交审核。',
    rejected: '按审核意见调整分镜后，重新生成并提交审核。',
    reviewing: '审核期间不能重新生成，请等待平台审核结果。',
    approved: '审核已通过，发布后才对读者可见。',
    published: '已发布；下架后读者将不可见，可随时重新发布。',
    offline: '已下架；可直接重新发布，或先按最新分镜重新生成。'
  })[status] || ''
})
const reviewNote = computed(() => {
  if (!['revision', 'rejected'].includes(video.value?.status)) return ''
  return reviews.value.find(record => record.reviewOpinion)?.reviewOpinion || ''
})
const statusLabels = { ai_reviewing: 'AI审核中', pending: '待人工审核', approved: '审核通过', rejected: '审核驳回' }
const storyboardStatus = status => statusLabels[status] || '待审核'
const storyboardLines = computed(() => documentText(storyboard.value?.content || '').split(/\n+/).map(line => line.trim()).filter(Boolean))
const goVideos = () => goWorksModule('videos')
const goCollection = () => { if (video.value?.workId) router.push('/works/videos/collection/' + video.value.workId); else goVideos() }
const openWork = () => video.value?.workId && router.push('/works/' + video.value.workId)
async function load() {
  pending.value = true; error.value = ''
  video.value = null; storyboard.value = null; collection.value = {}; versions.value = []; reviews.value = []
  try {
    const detail = await api.value.getVideo(route.params.videoId)
    video.value = detail.video
    if (!video.value) throw new Error('视频详情为空')
    storyboard.value = detail.storyboard || null
    collection.value = detail.collection || {}
    versions.value = detail.versions || []
    reviews.value = detail.reviewRecords || []
  } catch (failure) {
    error.value = failure.message || '视频不存在或无权访问'
    await handleError(failure)
  } finally { pending.value = false }
}
async function act(action, request, message) {
  if (acting.value) return
  acting.value = action
  try {
    await request()
    ElMessage.success(message)
    await load()
  } catch (failure) { await handleError(failure) }
  finally { acting.value = '' }
}
const refresh = () => act('refresh', () => Promise.resolve(), '状态已刷新')
const sync = () => act('sync', () => api.value.syncVideo(video.value.videoId), '已按最新分镜重新生成')
const publish = () => act('publish', () => api.value.publishVideo(video.value.videoId), '视频已发布')
const offline = () => act('offline', () => api.value.offlineVideo(video.value.videoId), '视频已下架')
async function submit() {
  if (acting.value) return
  try { await ElMessageBox.confirm('提交后审核期间不能重新生成，确认提交？', '提交审核', { confirmButtonText: '确认提交', cancelButtonText: '取消' }) } catch { return }
  await act('submit', () => api.value.submitVideoReview(video.value.videoId), '已提交审核')
}
async function remove() {
  if (acting.value) return
  try { await ElMessageBox.confirm('删除后视频和版本记录不可恢复，确认删除？', '删除视频', { confirmButtonText: '确认删除', cancelButtonText: '取消', type: 'warning' }) } catch { return }
  acting.value = 'delete'
  try {
    await api.value.deleteVideo(video.value.videoId)
    ElMessage.success('视频已删除')
    goCollection()
  } catch (failure) { await handleError(failure) }
  finally { acting.value = '' }
}
onMounted(load)
</script>

<style scoped>
.video-detail-page .video-head { display: flex; flex-direction: column; gap: 6px; }
.video-sub { margin: 0; font-size: 13px; color: var(--ink-3); }
.video-summary { margin: 4px 0 0; font-size: 13.5px; line-height: 1.7; color: var(--ink-2); }
/* .detail-heading / .detail-status 只在 Detail.vue 的 scoped 样式里，不是全局类，这里按同一口径补一份。 */
.detail-heading { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; }
.detail-heading > * { min-width: 0; max-width: 100%; }
.detail-status { box-sizing: border-box; width: fit-content; padding: 3px 8px; font-weight: 600; line-height: 1.4; white-space: normal; overflow-wrap: anywhere; }
.video-actions { align-items: center; }
.video-actions .video-delete { color: var(--cinnabar); }
.video-actions .video-delete:hover:not(:disabled) { border-color: var(--cinnabar); }
.video-error { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 40px 0; }
.video-error h1 { margin: 0; font-family: var(--serif); font-size: 24px; }
.video-error p { margin: 0; color: var(--ink-3); font-size: 13px; }
.player-card { padding: 0; overflow: hidden; }
.video-player { aspect-ratio: 16 / 9; background: #101820; }
.video-player video { width: 100%; height: 100%; object-fit: contain; }
.generation-panel { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 28px 22px; }
.generation-panel > .tag { padding: 3px 10px; }
.generation-note { margin: 0; font-size: 13px; line-height: 1.6; color: var(--ink-2); }
.generation-error { margin: 0; padding: 8px 10px; border-left: 2px solid var(--cinnabar); background: var(--paper-2); font-size: 12.5px; line-height: 1.6; color: var(--ink-2); word-break: break-word; }
.generation-actions { display: flex; gap: 10px; }
.storyboard-meta { margin: 0 0 10px; font-size: 12.5px; color: var(--ink-3); }
.storyboard-item { padding: 10px 12px; border: 1px solid var(--rule); border-radius: 8px; background: var(--paper); }
.storyboard-item p { margin: 0; font-size: 13px; line-height: 1.7; color: var(--ink-2); white-space: pre-wrap; }
.asset-empty { margin: 0; font-size: 12.5px; color: var(--ink-3); }
/* .side-card .rows 同样是 Detail.vue 的 scoped 规则，右栏信息列表需要同一套布局。 */
.side-card .rows { display: grid; gap: 9px; margin: 0; padding: 0; }
.side-card .rows > div { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0; padding: 0 0 8px; border: 0; border-bottom: 1px solid var(--rule); background: none; font-size: 13px; }
.side-card .rows > div:last-child { padding-bottom: 0; border-bottom: 0; }
.side-card .rows dt { color: var(--ink-3); }
.side-card .rows dd { margin: 0; color: var(--ink); text-align: right; font-variant-numeric: tabular-nums; }
.side-card .rows dd.ok { color: var(--bamboo); }
.side-card .rows dd.off { color: var(--ink-3); }
.version-list { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; list-style: none; }
.version-list li { display: flex; flex-direction: column; gap: 2px; padding-left: 10px; border-left: 2px solid var(--rule); }
.version-list li[data-current="true"] { border-left-color: var(--cinnabar); }
.version-head { display: flex; align-items: center; gap: 8px; font-size: 13px; }
.version-note { font-size: 12px; color: var(--ink-2); }
.version-list time { font-size: 11px; color: var(--ink-3); }
</style>
