<template>
  <div class="work-page detail-page collection-page">
    <div class="detail-top">
      <button type="button" class="back" @click="goCollections">← 视频合集</button>
      <div v-if="work" class="head-actions">
        <NewVideoMenu :work-id="work.workId" :can-create="canCreate" />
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
            <NewVideoMenu :work-id="work.workId" :can-create="canCreate" />
            <button type="button" class="btn quiet" @click="openWork">查看剧本</button>
            <span class="cost">视频可由分镜生成，也可直接上传；每条视频独立提交审核与发布，合集只做归集。</span>
          </div>
        </section>

        <section class="catalog-card">
          <h2 class="card-head" @click="toggle('videos')">
            <span class="h2-title">合集内的视频<small>AI 生成或本地成片</small></span>
            <span class="count">{{ visibleVideos.length }} 条</span>
            <button type="button" class="card-toggle" :aria-expanded="!collapsed.videos" aria-label="收起或展开合集内的视频" @click.stop="toggle('videos')"><span class="chev" aria-hidden="true">▾</span></button>
          </h2>
          <div v-show="!collapsed.videos" class="card-body">
            <template v-if="visibleVideos.length">
              <section v-for="group in videoGroups" :key="group.key" class="collection-group">
                <h3 class="collection-group-title">{{ group.label }}<small>{{ group.videos.length }} 条</small></h3>
                <div class="video-grid">
              <article v-for="video in group.videos" :key="video.videoId" class="video-card">
                <button type="button" class="video-open" @click="openVideo(video)">
                  <span class="video-thumb" :class="{ empty: !video.videoUrl && !video.coverUrl }">
                    <img v-if="video.coverUrl" :src="avatarUrl(video.coverUrl)" alt="" loading="lazy" decoding="async" />
                    <video v-else-if="video.videoUrl" :src="mediaUrl(video.videoUrl)" preload="none" muted playsinline aria-hidden="true"></video>
                    <span v-else class="thumb-glyph" aria-hidden="true">{{ video.title?.slice(0, 1) }}</span>
                  </span>
                  <span class="video-copy">
                    <span class="video-title">{{ video.title }}</span>
                    <span class="video-meta">{{ video.chapterTitle || '未关联章节' }}<template v-if="video.shotNo"> · 镜头 {{ video.shotNo }}</template> · {{ formatDuration(video.durationSeconds) }}</span>
                    <span class="video-summary">{{ video.summary || '尚未填写简介。' }}</span>
                    <span v-if="video.shotText" class="video-shot">{{ video.shotText }}</span>
                  </span>
                </button>
                <div class="video-foot">
                  <span class="video-tags">
                    <span class="tag" :class="generationStateOf(video.generationStatus).tone">{{ generationStateOf(video.generationStatus).label }}</span>
                    <span class="tag" :class="videoStateOf(video.status).tone">{{ videoStateOf(video.status).label }}</span>
                  </span>
                  <button v-if="canDelete(video)" type="button" class="video-del" :disabled="deletingId === video.videoId" @click="removeVideo(video)">{{ deletingId === video.videoId ? '删除中…' : '删除' }}</button>
                </div>
              </article>
                </div>
              </section>
            </template>
            <LoadState v-else empty empty-text="这个合集还没有视频，新建第一条。">
              <NewVideoMenu small :can-create="canCreate" />
            </LoadState>
          </div>
        </section>

        <section class="catalog-card asset-card">
          <h2 class="card-head" @click="toggle('storyboards')">
            <span class="h2-title">分镜信息<small>AI 视频的取景依据</small></span>
            <span class="count">{{ storyboards.length }} 条</span>
            <button type="button" class="card-toggle" :aria-expanded="!collapsed.storyboards" aria-label="收起或展开分镜信息" @click.stop="toggle('storyboards')"><span class="chev" aria-hidden="true">▾</span></button>
          </h2>
          <div v-show="!collapsed.storyboards" class="card-body">
            <LoadState v-if="assetsPending" pending />
            <div v-else-if="storyboards.length" class="asset-rows">
              <div v-for="storyboard in storyboards" :key="storyboard.storyboardId || storyboard.id" class="asset-row">
                <span class="asset-row-head">
                  <b>{{ storyboard.chapterTitle || storyboard.title || '未命名分镜' }}</b>
                  <span class="tag" :class="storyboardState(storyboard.status).tone">{{ storyboardState(storyboard.status).label }}</span>
                </span>
                <small>{{ words(storyboard.wordCount) }}<template v-if="storyboard.chapterNo"> · 第 {{ storyboard.chapterNo }} 章</template></small>
                <p>{{ preview(storyboard.content) }}</p>
              </div>
            </div>
            <p v-else class="asset-empty">这部剧本还没有分镜，去创作工作台生成分镜后再回来。</p>
          </div>
        </section>

        <section class="catalog-card asset-card">
          <h2 class="card-head" @click="toggle('props')">
            <span class="h2-title">道具信息<small>来自创作台账</small></span>
            <span class="count">{{ propGroups.reduce((total, group) => total + group.lines.length, 0) }} 条</span>
            <button type="button" class="card-toggle" :aria-expanded="!collapsed.props" aria-label="收起或展开道具信息" @click.stop="toggle('props')"><span class="chev" aria-hidden="true">▾</span></button>
          </h2>
          <div v-show="!collapsed.props" class="card-body">
            <LoadState v-if="assetsPending" pending />
            <div v-else-if="propGroups.length" class="prop-groups">
              <div v-for="group in propGroups" :key="group.label" class="prop-group">
                <small class="prop-label">{{ group.label }}</small>
                <div v-for="(line, index) in group.lines" :key="index" class="prop-row">{{ line }}</div>
              </div>
            </div>
            <p v-else class="asset-empty">创作台账「重要道具 / 物品位置」还是空的。</p>
          </div>
        </section>

        <section class="catalog-card">
          <h2 class="card-head" @click="toggle('records')">
            <span class="h2-title">AI 生成视频记录<small>每次提交的模型、时长与结果</small></span>
            <span class="count">{{ records.length }} 条</span>
            <button type="button" class="card-toggle" :aria-expanded="!collapsed.records" aria-label="收起或展开生成记录" @click.stop="toggle('records')"><span class="chev" aria-hidden="true">▾</span></button>
          </h2>
          <div v-show="!collapsed.records" class="card-body">
            <LoadState v-if="assetsPending" pending />
            <div v-else-if="records.length" class="record-rows">
              <div v-for="record in records" :key="record.videoId" class="record-row">
                <span class="record-main">
                  <b>{{ record.chapterTitle || record.title || '未命名分镜' }}</b>
                  <small>{{ record.modelName || record.modelKey || '模型未知' }} · {{ record.durationSeconds ? record.durationSeconds + ' 秒' : '时长未记录' }}</small>
                  <small v-if="record.generationError" class="record-error">{{ record.generationError }}</small>
                </span>
                <span class="record-side">
                  <span class="tag" :class="generationStateOf(record.generationStatus).tone">{{ generationStateOf(record.generationStatus).label }}</span>
                  <small>{{ dateText(record.createTime) }}</small>
                </span>
              </div>
            </div>
            <p v-else class="asset-empty">还没有生成记录，生成第一条视频后会在这里列出。</p>
          </div>
        </section>
      </div>

      <aside class="side-stack">
        <section class="side-card">
          <h3 class="card-head" @click="toggle('info')">
            <span>合集信息</span>
            <button type="button" class="card-toggle" :aria-expanded="!collapsed.info" aria-label="收起或展开合集信息" @click.stop="toggle('info')"><span class="chev" aria-hidden="true">▾</span></button>
          </h3>
          <dl v-show="!collapsed.info" class="rows side-rows card-body card-body-side">
            <div><dt>所属剧本</dt><dd>{{ work.title }}</dd></div>
            <div><dt>成片数量</dt><dd>{{ stats.videoCount ?? videos.length }} 条</dd></div>
            <div><dt>已生成</dt><dd class="ok">{{ stats.readyCount ?? 0 }} 条</dd></div>
            <div><dt>审核中</dt><dd>{{ stats.reviewingCount ?? 0 }} 条</dd></div>
            <div><dt>已发布</dt><dd>{{ stats.publishedCount ?? 0 }} 条</dd></div>
            <div><dt>总时长</dt><dd>{{ formatDuration(stats.totalDurationSeconds) }}</dd></div>
          </dl>
        </section>

        <section class="side-card">
          <h3 class="card-head" @click="toggle('characters')">
            <span>人物关系</span>
            <button type="button" class="card-toggle" :aria-expanded="!collapsed.characters" aria-label="收起或展开人物关系" @click.stop="toggle('characters')"><span class="chev" aria-hidden="true">▾</span></button>
          </h3>
          <div v-show="!collapsed.characters" class="card-body card-body-side">
            <LoadState v-if="assetsPending" pending />
            <div v-else-if="characters.length" class="character-grid side-characters">
              <article v-for="character in characters" :key="character.characterId" class="character-card">
                <span class="character-avatar" aria-hidden="true">
                  <img v-if="character.avatarUrl && !avatarBroken[character.characterId]" :src="avatarUrl(character.avatarUrl)" alt="" @error="avatarBroken[character.characterId] = true" />
                  <template v-else>{{ character.name?.slice(0, 1) || '?' }}</template>
                </span>
                <div class="character-copy">
                  <b>{{ character.name || '未命名人物' }}<em v-if="character.alias">（{{ character.alias }}）</em></b>
                  <small>{{ roleLabel(character.roleType) }}</small>
                  <p>{{ character.intro || '尚未填写人物简介。' }}</p>
                </div>
              </article>
            </div>
            <p v-else class="asset-empty">这部剧本还没有人物档案，在创作台账里补充「主要人物」后会显示在这里。</p>
          </div>
        </section>
      </aside>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { usePortal } from '../../../utils/portal.js'
import { avatarUrl, mediaUrl } from '../../../utils/avatarUrl.js'
import { dateText, words } from '../../../utils/creator.js'
import { documentText } from '../../../utils/document.js'
import { formatDuration, generationStateOf, ledgerLines, videoStateOf } from '../../../utils/video.js'
import LoadState from '../../../components/LoadState.vue'
import NewVideoMenu from './NewVideoMenu.vue'

const { api, canCreate, handleError } = usePortal()
const route = useRoute()
const router = useRouter()
const work = ref(null)
const videos = ref([])
const stats = ref({})
const characters = ref([])
const storyboards = ref([])
const ledger = ref({})
const records = ref([])
const assetsPending = ref(true)
const pending = ref(true)
const error = ref('')
const collapsed = ref({ storyboards: true, props: true, records: true })
const avatarBroken = reactive({})
const visibleVideos = computed(() => videos.value.filter(video => video.generationStatus !== 'failed'))
// 按来源分镜分组：每个分镜一个合集小节，自由创作视频单独一组；组内按镜头号排序（后端已排）。
const videoGroups = computed(() => {
  const groups = []
  const byKey = new Map()
  for (const video of visibleVideos.value) {
    const key = video.sourceStoryboardId ? String(video.sourceStoryboardId) : 'free'
    if (!byKey.has(key)) {
      const group = { key, label: video.sourceStoryboardId ? `《${video.chapterTitle || '未命名分镜'}》` : '自由创作', videos: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    byKey.get(key).videos.push(video)
  }
  return groups
})
const deletingId = ref(null)
function canDelete(video) { return !['reviewing', 'published'].includes(video.status) }
async function removeVideo(video) {
  if (deletingId.value) return
  try {
    await ElMessageBox.confirm(`删除《${video.title}》后不可恢复，确认删除？`, '删除视频', { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' })
  } catch { return }
  deletingId.value = video.videoId
  try {
    await api.value.deleteVideo(video.videoId)
    ElMessage.success('视频已删除')
    videos.value = videos.value.filter(item => item.videoId !== video.videoId)
    if (typeof stats.value.videoCount === 'number' && stats.value.videoCount > 0) stats.value.videoCount -= 1
  } catch (failure) { await handleError(failure) }
  finally { deletingId.value = null }
}
const loadedSections = reactive({ characters: false, storyboards: false, props: false, records: false })
function ensureSectionLoaded(key) {
  const workId = route.params.workId
  if (!workId) return
  if (key === 'storyboards' && !loadedSections.storyboards) {
    loadedSections.storyboards = true
    api.value.listWorkStoryboards(workId).then(rows => {
      storyboards.value = Array.isArray(rows) ? rows : rows?.list || rows?.rows || []
    }).catch(() => { storyboards.value = [] })
  } else if (key === 'props' && !loadedSections.props) {
    loadedSections.props = true
    api.value.getWorkLedger(workId).then(res => { ledger.value = res || {} }).catch(() => { ledger.value = {} })
  } else if (key === 'records' && !loadedSections.records) {
    loadedSections.records = true
    api.value.listVideoRecords(workId).then(rows => { records.value = rows || [] }).catch(() => { records.value = [] })
  }
}
function toggle(key) {
  collapsed.value[key] = !collapsed.value[key]
  if (!collapsed.value[key]) ensureSectionLoaded(key)
}
const coverFailed = ref(false)
const cover = computed(() => (coverFailed.value ? '' : avatarUrl(work.value?.cover)))
const propGroups = computed(() => [
  { label: '重要道具', lines: ledgerLines(ledger.value.props) },
  { label: '物品位置', lines: ledgerLines(ledger.value.items) }
].filter(group => group.lines.length))
const roleLabels = { lead: '主角', supporting: '配角', guest: '客串' }
const storyboardLabels = { ai_reviewing: 'AI审核中', pending: '待审核', approved: '审核通过', rejected: '审核驳回' }
function roleLabel(roleType) { return roleLabels[roleType] || '角色' }
function storyboardState(status) {
  const label = storyboardLabels[status] || '待审核'
  const tone = status === 'approved' ? 'ok' : status === 'rejected' ? 'bad' : 'wait'
  return { label, tone }
}
function preview(content) {
  const text = documentText(content).replace(/\s+/g, ' ').trim()
  return text ? (text.length > 120 ? text.slice(0, 120) + '…' : text) : '尚未填写分镜内容。'
}
function goCollections() { router.push('/works?module=videos') }
function openWork() { if (work.value?.workId) router.push({ path: '/works/' + work.value.workId, query: { from: 'video-collection', workId: work.value.workId } }) }
function openVideo(video) { router.push('/works/videos/' + video.videoId) }
async function loadAssets(workId) {
  assetsPending.value = true
  loadedSections.characters = true
  try {
    characters.value = (await api.value.listWorkCharacters(workId)) || []
  } catch {
    characters.value = []
  } finally {
    assetsPending.value = false
  }
}
async function load() {
  pending.value = true; error.value = ''
  try {
    const detail = await api.value.getVideoCollection(route.params.workId)
    work.value = detail?.work || null
    if (!work.value) throw new Error('合集详情为空')
    videos.value = detail.videos || []
    stats.value = detail.stats || {}
    loadAssets(route.params.workId)
  } catch (failure) {
    error.value = failure.message || '合集不存在或无权访问'
    await handleError(failure)
  } finally { pending.value = false }
}
onMounted(load)
</script>

<style scoped>
.collection-error { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; padding: 40px 0; }
.head-actions { margin-left: auto; }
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
.video-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
.card-body { max-height: min(62vh, 560px); overflow-y: auto; overscroll-behavior: contain; padding-right: 6px; scrollbar-width: thin; scrollbar-color: var(--rule-2) transparent; }
.card-body::-webkit-scrollbar { width: 8px; }
.card-body::-webkit-scrollbar-thumb { background: var(--rule-2); border-radius: 4px; }
.card-body::-webkit-scrollbar-track { background: transparent; }
.card-body-side { max-height: min(46vh, 380px); }
.h2-title { display: flex; align-items: baseline; flex-wrap: wrap; gap: 10px; }
.card-head { cursor: pointer; user-select: none; }
.card-head:hover .card-toggle { color: var(--ink); border-color: #9ab1c1; }
.card-toggle { display: inline-grid; place-items: center; width: 30px; height: 30px; flex: none; border: 1px solid var(--rule); border-radius: 7px; background: #fff; color: var(--ink-2); cursor: pointer; }
.card-toggle:hover { color: var(--ink); border-color: #9ab1c1; }
.card-toggle:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.card-toggle .chev { display: block; font-size: 15px; line-height: 1; transition: transform .15s; }
.card-toggle[aria-expanded="false"] .chev { transform: rotate(-90deg); }
.catalog-card > h2 .card-toggle { margin-left: 2px; }
.side-card > h3 .card-toggle { margin-left: auto; }
.character-grid.side-characters { grid-template-columns: minmax(0, 1fr); }
.video-card { display: flex; flex-direction: column; border: 1px solid var(--rule); border-radius: 10px; background: var(--paper-2); overflow: hidden; }
.video-card:hover { border-color: #9ab1c1; box-shadow: 0 6px 16px rgb(31 58 81 / 8%); }
.video-open { display: flex; flex: 1; flex-direction: column; padding: 0; border: 0; background: none; text-align: left; font: inherit; color: inherit; cursor: pointer; }
.video-open:focus-visible { outline: 2px solid var(--indigo); outline-offset: -2px; }
.video-thumb { position: relative; display: grid; place-items: center; aspect-ratio: 16 / 9; overflow: hidden; background: linear-gradient(160deg, #24313d, #101820); }
.video-thumb video, .video-thumb img { width: 100%; height: 100%; object-fit: cover; }
.video-thumb.empty .thumb-glyph { color: rgb(255 255 255 / .45); font-family: var(--serif); font-size: 26px; }
.video-copy { display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 10px 12px 0; }
.video-title { display: -webkit-box; -webkit-line-clamp: 1; line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; font-family: var(--serif); font-size: 15px; }
.video-meta { font-size: 12px; color: var(--ink-3); }
.video-summary { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 13px; line-height: 1.5; color: var(--ink-2); }
.collection-group { margin-top: 18px; }
.collection-group:first-child { margin-top: 0; }
.collection-group-title { display: flex; align-items: baseline; gap: 8px; margin: 0 0 10px; font-family: var(--serif); font-size: 16px; color: var(--ink); }
.collection-group-title small { font-family: inherit; font-size: 12px; color: var(--ink-3); }
.video-shot { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 12px; line-height: 1.5; color: var(--ink-3); }
.video-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px 10px; }
.video-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.video-del { flex: none; padding: 3px 9px; border: 1px solid var(--rule-2); border-radius: 999px; background: #fff; color: var(--ink-3); font: inherit; font-size: 12px; cursor: pointer; }
.video-del:hover { border-color: var(--cinnabar); color: var(--cinnabar); }
.video-del:disabled { opacity: .6; cursor: default; }
.asset-empty { margin: 0; padding: 10px 0; color: var(--ink-3); font-size: 13px; }
.character-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.character-card { display: grid; grid-template-columns: 56px minmax(0, 1fr); gap: 12px; padding: 12px; border: 1px solid var(--rule); border-radius: 10px; background: var(--paper-2); }
.character-avatar { display: grid; place-items: center; width: 56px; height: 56px; border-radius: 50%; overflow: hidden; background: linear-gradient(160deg, #24313d, #101820); color: rgb(255 255 255 / .6); font-family: var(--serif); font-size: 20px; }
.character-avatar img { width: 100%; height: 100%; object-fit: cover; }
.character-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.character-copy b { font-family: var(--serif); font-size: 15px; }
.character-copy b em { font-style: normal; color: var(--ink-3); font-size: 12px; }
.character-copy small { color: var(--ink-3); font-size: 12px; }
.character-copy p { margin: 0; display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; color: var(--ink-2); font-size: 13px; line-height: 1.5; }
.asset-rows { display: flex; flex-direction: column; gap: 10px; }
.asset-row { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--rule); border-radius: 10px; background: var(--paper-2); }
.asset-row-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.asset-row-head b { font-family: var(--serif); font-size: 15px; }
.asset-row small { color: var(--ink-3); font-size: 12px; }
.asset-row p { margin: 0; color: var(--ink-2); font-size: 13px; line-height: 1.55; }
.prop-groups { display: flex; flex-direction: column; gap: 12px; }
.prop-group { display: flex; flex-direction: column; gap: 6px; }
.prop-label { color: var(--ink-3); font-size: 12px; }
.prop-row { padding: 8px 12px; border-left: 3px solid var(--rule); border-radius: 4px; background: var(--paper-2); color: var(--ink-2); font-size: 13px; line-height: 1.5; }
.record-rows { display: flex; flex-direction: column; gap: 8px; }
.record-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; padding: 10px 12px; border: 1px solid var(--rule); border-radius: 10px; background: var(--paper-2); }
.record-main { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.record-main b { font-family: var(--serif); font-size: 14px; }
.record-main small { color: var(--ink-3); font-size: 12px; }
.record-main .record-error { color: var(--vermilion, #a33); }
.record-side { display: flex; flex-direction: column; align-items: flex-end; gap: 5px; flex: none; }
.record-side small { color: var(--ink-3); font-size: 12px; white-space: nowrap; }
@media (max-width: 720px) {
  .character-grid { grid-template-columns: minmax(0, 1fr); }
  .video-grid { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); }
}
</style>
