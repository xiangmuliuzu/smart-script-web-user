<template>
  <div class="work-page detail-page">
    <div class="detail-top">
      <button type="button" class="back-icon-btn" aria-label="返回上一页" title="返回上一页" @click="goBack">
        <el-icon aria-hidden="true"><Back /></el-icon>
      </button>
      <div v-if="work" class="head-actions">
        <!-- 详情页保留「编辑」入口，并可直接删除作品；作品设置、试读仍收在创作工作台。 -->
        <button type="button" class="btn" @click="editWork"><el-icon aria-hidden="true"><Edit /></el-icon>编辑</button>
        <button type="button" class="btn quiet danger-text" @click="deleteVisible = true">删除作品</button>
      </div>
    </div>
    <LoadState :pending="pending" :error="error" :retry="load" />
    <div v-if="!pending && !error && work" class="detail-grid">
      <div class="detail-main">
        <section class="hero-card">
          <div class="workhead">
            <div class="wh-cover" :class="{ 'script-cover': !(avatarUrl(work.cover) && !coverFailed) }">
              <img v-if="avatarUrl(work.cover) && !coverFailed" :src="avatarUrl(work.cover)" alt="作品封面" @error="coverFailed = true" />
              <template v-else><span class="script-slip">{{ work.title }}</span><span class="bg-glyph" aria-hidden="true">{{ work.title?.slice(0, 1) }}</span></template>
            </div>
            <div class="wh-body">
              <div class="detail-heading">
                <h1 class="detail-title">《{{ work.title }}》</h1>
                <span class="tag detail-status" :class="workDisplayState.tone">{{ workDisplayState.label }}</span>
              </div>
              <p class="work-info">短剧 · {{ work.genreName || '未分类' }} ｜ {{ work.episodeCount ?? chapters.length }} 章 ｜ {{ words(work.wordCount) }} ｜ 最近更新 {{ dateText(work.updateTime).slice(5) }}</p>
              <p class="wh-intro">{{ work.summary || '暂无简介' }}</p>
              <dl v-if="introSnapshot && (introSnapshot.coreConflict || introSnapshot.narrativeStyle || introSnapshot.contentBoundary)" class="intro-facts">
                <div v-if="introSnapshot.coreConflict"><dt>核心冲突</dt><dd>{{ introSnapshot.coreConflict }}</dd></div>
                <div v-if="introSnapshot.narrativeStyle"><dt>叙事风格</dt><dd>{{ introSnapshot.narrativeStyle }}</dd></div>
                <div v-if="introSnapshot.contentBoundary"><dt>内容边界</dt><dd>{{ introSnapshot.contentBoundary }}</dd></div>
              </dl>
            </div>
          </div>
          <div class="row section-actions"><button class="btn" :disabled="!editable || creating" @click="editChapter(null)">{{ creating ? '正在新建…' : '＋ 写新章节' }}</button><button class="btn quiet" :disabled="!editable || creating" @click="editStoryboard()">＋ 写新分镜</button><span class="cost">{{ !editable ? '作品审核中暂不可编辑，可在创作工作台查看审核进度' : reviewApproved ? (onShelf ? '作品已上架到书城；修改后需重新提交审核' : '审核已通过，请确认信息后手动上架到书城') : '章节随作品审核，通过后可在创作工作台为每章开启试读；分镜提交后由平台单独审核' }}</span></div>
        </section>

        <section class="catalog-card">
          <h2>章节目录<small>章节审核状态；试读在创作工作台的本章概要里设置</small><span class="count">{{ chapters.length }} 章</span></h2>
          <div class="creator-catalog-scroll">
            <div v-if="chapters.length" class="tbl"><table><thead><tr><th class="seq-col">序</th><th>章节标题</th><th class="num">字数</th><th>审核状态</th><th>操作</th></tr></thead><tbody><tr v-for="chapter in chapters" :key="chapter.chapterId"><td class="num">{{ String(chapter.chapterNo).padStart(2, '0') }}</td><td>{{ chapter.chapterTitle }}</td><td class="num">{{ Number(chapter.wordCount || 0).toLocaleString() }}</td><td><span class="tag" :class="chapterState(chapter).tone">{{ chapterState(chapter).label }}</span></td>
              <td><button class="btn sm" :class="{ quiet: chapterState(chapter).tone !== 'bad' }" :disabled="!editable" @click="editChapter(chapter)">{{ chapterState(chapter).tone === 'bad' ? '修改' : '编辑' }}</button></td></tr></tbody></table></div>
            <LoadState v-else empty-text="还没有章节，写下故事的第一幕。" />
          </div>
        </section>

        <section class="catalog-card storyboard-catalog">
          <h2>分镜目录<small>按场次、镜号查看分镜成果</small><span class="count">{{ storyboards.length }} 条</span></h2>
          <div class="creator-catalog-scroll storyboard-scroll">
            <div v-if="storyboardLoading" class="catalog-placeholder">正在加载分镜目录…</div>
            <div v-else-if="storyboards.length" class="tbl"><table><thead><tr><th>分镜标题</th><th>关联章节</th><th>镜头数</th><th>审核状态</th><th>试读</th><th>更新时间</th></tr></thead><tbody><tr v-for="storyboard in storyboards" :key="storyboard.storyboardId || storyboard.id"><td>{{ storyboard.chapterTitle || storyboard.title || storyboard.name || '未命名分镜' }}</td><td>{{ storyboard.chapterTitle || (storyboard.chapterNo ? `第 ${storyboard.chapterNo} 章` : '作品级') }}</td><td>{{ storyboard.shotCount ?? storyboard.totalShots ?? storyboard.wordCount ?? '—' }}</td><td><span class="tag" :class="storyboard.status === 'approved' ? 'ok' : ''">{{ storyboardStatus(storyboard.status) }}</span></td><td><span class="tag" :class="storyboardTrialEnabled(storyboard) ? 'ok' : 'off'">{{ storyboardTrialEnabled(storyboard) ? '已开启' : '未开启' }}</span><small class="trial-source">跟随关联章节</small></td><td>{{ storyboard.updateTime || storyboard.updatedAt || '—' }}</td></tr></tbody></table></div>
            <div v-else class="catalog-placeholder storyboard-empty"><span class="storyboard-glyph">▦</span><strong>分镜目录已建立</strong><p>当前还没有分镜成果。使用 AI 分镜生成，或完成分镜任务交付后，内容会按场次和镜号显示在这里。</p></div>
          </div>
        </section>

        <section class="catalog-card asset-catalog">
          <h2>资产详情<small>人物、道具与创作上下文</small><span class="count">{{ assetCount }} 项</span></h2>
          <div class="tabs asset-tabs" role="tablist" aria-label="资产分类">
            <button v-for="item in assetTabs" :key="item.value" type="button" role="tab" :aria-selected="assetTab === item.value" :tabindex="assetTab === item.value ? 0 : -1" @click="assetTab = item.value">{{ item.label }}</button>
          </div>
          <div class="creator-catalog-scroll asset-scroll">
            <LoadState v-if="assetPending" pending loading-text="正在加载资产…" />

            <template v-else-if="assetTab === 'characters'">
              <div v-if="characters.length" class="asset-grid">
                <article v-for="character in characters" :key="character.characterId" class="asset-card-item">
                  <span class="asset-avatar" aria-hidden="true">
                    <img v-if="character.avatarUrl" :src="avatarUrl(character.avatarUrl)" alt="" @error="character.avatarFailed = true" />
                    <template v-else>{{ character.name?.slice(0, 1) || '?' }}</template>
                  </span>
                  <div class="asset-copy">
                    <b>{{ character.name || '未命名人物' }}<em v-if="character.alias">（{{ character.alias }}）</em></b>
                    <small class="asset-kind">{{ roleLabel(character.roleType) }}</small>
                    <p>{{ character.intro || '尚未填写人物简介。' }}</p>
                  </div>
                </article>
              </div>
              <p v-else class="asset-empty">这部作品还没有人物档案，可在创作工作台的人物信息里整理。</p>
            </template>

            <template v-else-if="assetTab === 'props'">
              <div v-if="props.length" class="asset-grid">
                <article v-for="item in props" :key="item.key" class="asset-card-item">
                  <span class="asset-mark" aria-hidden="true">{{ item.name?.slice(0, 1) || '◇' }}</span>
                  <div class="asset-copy">
                    <b>{{ item.name }}</b>
                    <small class="asset-kind">{{ [item.owner && '归属：' + item.owner, item.count && '数量：' + item.count, item.state].filter(Boolean).join(' · ') || '道具' }}</small>
                    <p>{{ item.desc || '暂无道具描述。' }}</p>
                  </div>
                </article>
              </div>
              <p v-else class="asset-empty">创作台账「重要道具」还是空的，可在创作工作台里整理。</p>
            </template>

            <template v-else-if="assetTab === 'items'">
              <div v-if="ledgerItems.length" class="asset-rows">
                <div v-for="line in ledgerItems" :key="line" class="asset-row">{{ line }}</div>
              </div>
              <p v-else class="asset-empty">创作台账「物品位置」还是空的，可在创作工作台里整理。</p>
            </template>

            <template v-else>
              <dl v-if="contextRows.length" class="rows side-rows asset-rows-dl">
                <div v-for="row in contextRows" :key="row.label"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></div>
              </dl>
              <p v-else class="asset-empty">暂无创作上下文，可在创作工作台整理故事核心、世界与大纲。</p>
            </template>
          </div>
        </section>

        <section class="catalog-card video-catalog">
          <h2>视频详情<small>由分镜生成的成片与上传成片</small><span class="count">{{ videos.length }} 条</span></h2>
          <div class="creator-catalog-scroll video-scroll">
            <div v-if="videoPending" class="catalog-placeholder">正在加载视频…</div>
            <div v-else-if="videos.length" class="asset-grid video-asset-grid">
              <article v-for="video in videos" :key="video.videoId" class="asset-card-item video-asset">
                <button type="button" class="video-thumb" :class="{ empty: !video.videoUrl && !video.coverUrl }" @click="openVideo(video)">
                  <img v-if="video.coverUrl" :src="avatarUrl(video.coverUrl)" alt="" loading="lazy" decoding="async" />
                  <video v-else-if="video.videoUrl" :src="mediaUrl(video.videoUrl)" preload="none" muted playsinline aria-hidden="true"></video>
                  <span v-else class="thumb-glyph" aria-hidden="true">{{ video.title?.slice(0, 1) }}</span>
                </button>
                <div class="asset-copy">
                  <b class="video-asset-title" role="link" tabindex="0" @click="openVideo(video)" @keydown.enter.prevent="openVideo(video)">{{ video.title || '未命名视频' }}</b>
                  <small class="asset-kind">{{ storyboardRef(video) }} · {{ formatDuration(video.durationSeconds) }}</small>
                  <span class="video-asset-tags">
                    <span class="tag" :class="generationStateOf(video.generationStatus).tone">{{ generationStateOf(video.generationStatus).label }}</span>
                    <span class="tag" :class="videoStateOf(video.status).tone">{{ videoStateOf(video.status).label }}</span>
                  </span>
                  <p>{{ video.summary || '尚未填写视频简介。' }}</p>
                </div>
              </article>
            </div>
            <div v-else class="catalog-placeholder"><span class="storyboard-glyph">▶</span><strong>还没有视频</strong><p>在创作工作台选择分镜生成视频，或上传成片后，会按分镜关联展示在这里。</p></div>
          </div>
        </section>
      </div>

      <aside class="side-stack">
        <section v-if="latestReview?.reviewOpinion && ['revision', 'rejected'].includes(work.status)" class="side-card"><div class="note bad">{{ latestReview.reviewOpinion }}</div></section>
        <section v-if="!canCreate" class="side-card"><div class="note info">实名认证尚未通过，当前仅可查看作品。</div></section>

        <section class="side-card">
          <h3>当前状态</h3>
          <dl class="summary side-summary"><div><dt>审核状态</dt><dd :class="workDisplayState.tone">{{ reviewApproved ? '已通过' : stateOf(work.status).label }}</dd></div><div><dt>书城状态</dt><dd :class="onShelf ? 'ok' : reviewApproved ? 'wait' : 'off'">{{ onShelf ? '已上架' : reviewApproved ? '待手动上架' : '未上架' }}</dd></div><div><dt>审核通过章节</dt><dd>{{ chapters.filter(trialAllowed).length }} <small>/ {{ work.episodeCount ?? chapters.length }}</small></dd></div><div><dt>章节总数</dt><dd>{{ chapters.length }}</dd></div></dl>
          <div v-if="reviewApproved" class="shelf-action"><button class="btn shelf-primary" :disabled="shelfing" @click="toggleShelf">{{ shelfing ? '处理中…' : onShelf ? '下架作品' : '上架到书城' }}</button><p>{{ pricingBlock || (onShelf ? '作品当前已在书城展示。' : '审核已通过，点击后才会展示在书城。') }}</p></div>
          <div class="row section-actions"><button class="btn" :disabled="!editable || !chapters.length || submitting" @click="submit">{{ submitting ? '提交中…' : reviewApproved ? '重新提交审核' : '提交审核' }}</button><button class="btn quiet" :disabled="!editable || submitting" @click="settingsVisible = true">作品设置</button><button class="btn quiet" @click="showVersions">查看版本历史</button></div>
          <p class="cost">审核通过不会自动上架；已上架作品改动后需要重新提交审核。</p>
        </section>

        <section class="side-card activity-card">
          <h3>动态</h3>
          <div class="tabs activity-tabs" role="tablist" aria-label="作品动态分类">
            <button v-for="item in activityTabs" :key="item.value" type="button" role="tab" :aria-selected="activityTab === item.value" :tabindex="activityTab === item.value ? 0 : -1" @click="activityTab = item.value">{{ item.label }}</button>
          </div>
          <LoadState v-if="activityTab === 'work'" :error="reviewError" :retry="loadReviews" :empty="!reviewError && !reviews.length" empty-text="暂无作品审核记录" />
          <ul v-if="activityTab === 'work' && !reviewError" class="timeline"><li v-for="review in reviews" :key="review.reviewId" :data-tone="review.status === 'approved' ? 'passed' : ['revision', 'rejected'].includes(review.status) ? 'revise' : ''"><time>{{ dateText(review.reviewEndTime || review.createdAt || review.createTime) }}</time><b>内容审核 · {{ reviewLabels[review.status] || '状态待确认' }}</b><p v-if="review.reviewOpinion">{{ review.reviewOpinion }}<span v-if="review.reviewerName"> —— 审核员 {{ review.reviewerName }}</span></p></li></ul>

          <LoadState v-if="activityTab === 'copyright'" :pending="copyrightPending" :error="copyrightError" :retry="loadCopyright" :empty="!copyrightPending && !copyrightError && !copyrightApps.length" empty-text="暂无版权审核记录" />
          <ul v-if="activityTab === 'copyright' && !copyrightPending && !copyrightError" class="timeline"><li v-for="app in copyrightApps" :key="app.applyId || app.payNo" :data-tone="copyrightTone(app) === 'ok' ? 'passed' : copyrightTone(app) === 'bad' ? 'revise' : ''"><time>{{ dateText(app.certTime || app.submitTime || app.createTime) }}</time><b>版权登记 · {{ applyStatusLabel(resolveApplyStatus(app)) }}</b><p v-if="app.rejectReason || app.certNo">{{ app.rejectReason || '证书编号 ' + app.certNo }}</p></li></ul>

          <LoadState v-if="activityTab === 'storyboard'" :pending="storyboardLoading" :error="storyboardError" :retry="loadStoryboards" :empty="!storyboardLoading && !storyboardError && !storyboards.length" empty-text="暂无分镜审核记录" />
          <ul v-if="activityTab === 'storyboard' && !storyboardLoading && !storyboardError" class="timeline"><li v-for="storyboard in storyboards" :key="storyboard.storyboardId" :data-tone="storyboard.status === 'approved' ? 'passed' : storyboard.status === 'rejected' ? 'revise' : ''"><time>{{ dateText(storyboard.reviewTime || storyboard.updateTime || storyboard.createTime) }}</time><b>{{ storyboard.chapterTitle || '未命名分镜' }} · {{ storyboardStatus(storyboard.status) }}</b><p v-if="storyboard.rejectReason">{{ storyboard.rejectReason }}</p></li></ul>

          <LoadState v-if="activityTab === 'inquiry'" :pending="inquiryPending" :error="inquiryError" :retry="loadInquiries" :empty="!inquiryPending && !inquiryError && !inquiries.length" empty-text="暂无询盘记录" />
          <ul v-if="activityTab === 'inquiry' && !inquiryPending && !inquiryError" class="timeline"><li v-for="inquiry in inquiries" :key="inquiry.inquiryId" :data-tone="['deal', 'accepted'].includes(inquiry.status) ? 'passed' : inquiry.status === 'rejected' ? 'revise' : ''"><time>{{ dateText(inquiry.createdAt || inquiry.createTime) }}</time><b>{{ inquiry.buyerName || '买方' }} · {{ inquiryStatusLabel(inquiry.status) }}</b><p>{{ inquiry.intendedUse || inquiry.message || '未填写用途' }}<span v-if="inquiry.budget != null"> —— 预算 {{ fenText(inquiry.budget) }}</span></p></li></ul>
        </section>
      </aside>
    </div>
  </div>
  <WorkSettings v-if="settingsVisible" v-model="settingsVisible" :work="work" @saved="load" />
  <WorkDelete v-if="deleteVisible" v-model="deleteVisible" :work="work" @deleted="goWorks" />
  <PortalLayer v-model="versionsVisible" title="版本历史" modal><LoadState :pending="versionLoading" :error="versionError" :retry="showVersions" :empty="!versionLoading && !versionError && !versions.length" /><ul class="timeline"><li v-for="version in versions" :key="version.versionId"><time>{{ dateText(version.createTime) }}</time><b>{{ version.version || version.versionNo || '作品版本' }}</b><p>{{ version.versionDesc || version.description || '暂无版本说明' }}</p></li></ul></PortalLayer>
</template>
<script setup>
import { computed, defineAsyncComponent, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Back, Edit } from '@element-plus/icons-vue'
import { chapterReviewState, canSetChapterTrial } from '../../utils/chapterReview.js'
import { usePortal } from '../../utils/portal.js'
import { avatarUrl, mediaUrl } from '../../utils/avatarUrl.js'
import { canEdit, stateOf, words, dateText, publishPricingBlockReason } from '../../utils/creator.js'
import { applyStatusLabel, applyStatusTone, resolveApplyStatus } from '../../utils/copyright.js'
import { formatDuration, generationStateOf, ledgerLines, videoStateOf } from '../../utils/video.js'
import { ledgerToBlueprint } from '../../utils/blueprint.js'
import LoadState from '../../components/LoadState.vue'
import PortalLayer from '../../components/PortalLayer.vue'
const WorkDelete = defineAsyncComponent(() => import('./Delete.vue'))
const WorkSettings = defineAsyncComponent(() => import('./Settings.vue'))
import { changeShelfStatus, listWorkStoryboards, listCopyrightApplications, listInquiries, listWorkCharacters, getWorkLedger } from '../../api/creator.js'
const { api, user, canCreate, goWorks, handleError } = usePortal()
const route = useRoute()
const router = useRouter()
const work = ref(null)
const coverFailed = ref(false)
const chapters = ref([])
const storyboards = ref([])
const storyboardLoading = ref(false)
const reviews = ref([])
const latestReview = ref(null)
// 动态分区：作品 / 版权 / 分镜 审核记录 + 询盘记录，按 tab 懒加载。
const activityTab = ref('work')
const activityTabs = [
  { value: 'work', label: '作品审核' },
  { value: 'copyright', label: '版权审核' },
  { value: 'storyboard', label: '分镜审核' },
  { value: 'inquiry', label: '询盘' }
]
const copyrightApps = ref([])
const copyrightPending = ref(false)
const copyrightError = ref('')
const inquiries = ref([])
const inquiryPending = ref(false)
const inquiryError = ref('')
const storyboardError = ref('')
// 资产详情：人物 / 道具 / 物品走角色库与创作台账，作品设定取台账转出的故事核心与世界。
const assetTab = ref('characters')
const assetTabs = [
  { value: 'characters', label: '人物信息' },
  { value: 'props', label: '道具信息' },
  { value: 'items', label: '物品信息' },
  { value: 'context', label: '作品设定' }
]
const characters = ref([])
const props = ref([])
const ledgerItems = ref([])
const ledgerBlueprint = ref(null)
const assetPending = ref(false)
const assetCount = computed(() => characters.value.length + props.value.length + ledgerItems.value.length)
const videos = ref([])
const videoPending = ref(false)
const roleLabels = { lead: '主角', supporting: '配角', guest: '客串' }
const roleLabel = role => roleLabels[role] || '角色'
// 分镜关联：视频只带 sourceStoryboardId 与章节标题，分镜标题按 id 从分镜目录里取。
const storyboardRef = video => {
  const match = storyboards.value.find(item => String(item.storyboardId ?? item.id ?? '') === String(video.sourceStoryboardId ?? ''))
  return match?.chapterTitle || video.chapterTitle || (video.sourceStoryboardId ? '分镜 #' + video.sourceStoryboardId : '未关联分镜')
}
const openVideo = video => { if (video?.videoId) router.push('/works/videos/' + video.videoId) }
const contextRows = computed(() => {
  const blueprint = ledgerBlueprint.value
  if (!blueprint) return []
  return [
    { label: '一句话梗概', value: blueprint.storyCore?.logline },
    { label: '核心冲突', value: blueprint.storyCore?.coreConflict },
    { label: '叙事风格', value: blueprint.storyCore?.narrativeStyle },
    { label: '世界与规则', value: blueprint.world?.setting },
    { label: '主线', value: blueprint.outline?.mainline },
    { label: '结局基调', value: blueprint.storyCore?.endingTone },
    { label: '计划集数', value: blueprint.planEpisodes ? blueprint.planEpisodes + ' 集' : '' },
    { label: '单集时长', value: blueprint.minutesPerEpisode ? blueprint.minutesPerEpisode + ' 分钟' : '' }
  ].filter(row => String(row.value || '').trim())
})
const pending = ref(true)
const error = ref('')
const reviewError = ref('')
const submitting = ref(false)
const deleteVisible = ref(false)
const settingsVisible = ref(false)
// 作品简介：详情页合并展示工作台「作品简介」的设定快照，读不到时只展示作品简介本身。
const introSnapshot = ref(null)
const versionsVisible = ref(false)
const versionLoading = ref(false)
const versionError = ref('')
const versions = ref([])
const shelfing = ref(false)
// 新建空白章进行中：防连点/防抖重复建章，避免意外触发 AI 扣费。
const creating = ref(false)
const editable = computed(() => canEdit(user.value, work.value))
const reviewApproved = computed(() => work.value?.status === 'published')
const onShelf = computed(() => work.value?.shelfStatus === 'on_shelf')
// 后端同样会拦，这里先算出上架前置原因，避免点一次失败请求。
const pricingBlock = computed(() => reviewApproved.value && !onShelf.value
  ? publishPricingBlockReason(work.value) : '')
const workDisplayState = computed(() => reviewApproved.value
  ? (onShelf.value ? { label: '已上架', tone: 'ok', stamp: 'passed' } : { label: '审核通过，待上架', tone: 'wait', stamp: 'passed' })
  : stateOf(work.value?.status))
const reviewLabels = { approved: '通过', pending: '等待审核', ai_reviewing: 'AI 审核中', reviewing: '审核中', revision: '需修改', rejected: '驳回' }
// 从视频合集进入剧本时带上来源，返回按钮回合集而不是落到剧本列表。
function goBack() {
  if (route.query.from === 'video-collection' && route.query.workId) {
    router.push('/works/videos/collection/' + route.query.workId)
    return
  }
  goWorks()
}
const chapterState = chapter => chapterReviewState(chapter, work.value?.status)
const trialAllowed = chapter => canSetChapterTrial(chapter, work.value?.status)
const storyboardStatus = status => ({ ai_reviewing: 'AI审核中', pending: '待人工审核', approved: '审核通过', rejected: '审核驳回' })[status] || '待审核'
// 作者视角的 readable 包含本人权限，不能用它判断是否对读者开放试读。
const storyboardTrialEnabled = storyboard => {
  const explicit = storyboard?.trialEnabled === true || storyboard?.trialEnabled === 1 || storyboard?.trialEnabled === '1'
  if (explicit) return true
  const title = String(storyboard?.chapterTitle || storyboard?.title || storyboard?.name || '').trim()
  const chapter = chapters.value.find(item => String(item.chapterTitle || '').trim() === title)
  return trialAllowed(chapter) && chapter.isFree === '1'
}
async function loadReviews() {
  reviewError.value = ''
  try { reviews.value = await api.value.listReviews(route.params.id) }
  catch (failure) { reviewError.value = failure.message; await handleError(failure) }
}
// 版权与询盘接口只支持按用户/关键词筛选，按作品精确匹配放在结果里做，
// 这样不必等后端加 workId 参数；分页范围取 50 条以覆盖单部作品的申请与询盘。
async function loadCopyright() {
  copyrightPending.value = true; copyrightError.value = ''
  try {
    const result = await listCopyrightApplications({ pageSize: 50 })
    const rows = Array.isArray(result) ? result : result?.list || result?.rows || []
    copyrightApps.value = rows.filter(item => String(item.workId ?? '') === String(route.params.id))
  } catch (failure) {
    copyrightError.value = failure.message; await handleError(failure)
  } finally { copyrightPending.value = false }
}
async function loadInquiries() {
  inquiryPending.value = true; inquiryError.value = ''
  try {
    const result = await listInquiries({ role: 'seller', pageNum: 1, pageSize: 50 })
    const rows = Array.isArray(result) ? result : result?.list || result?.rows || []
    inquiries.value = rows.filter(item => String(item.workId ?? '') === String(route.params.id))
  } catch (failure) {
    inquiryError.value = failure.message; await handleError(failure)
  } finally { inquiryPending.value = false }
}
const inquiryStatusLabel = status => ({ pending: '待处理', accepted: '已接受', quoted: '议价中', deal: '已达成', rejected: '已拒绝', closed: '已关闭' })[status] || status || '待处理'
const copyrightTone = app => applyStatusTone(resolveApplyStatus(app))
// 询盘预算从「分」换算展示，避免与订单金额口径混淆。
const fenText = value => '¥' + (Number(value || 0) / 100).toFixed(2)
const activityLoaded = { copyright: false, inquiry: false }
watch(activityTab, tab => {
  if (tab === 'copyright' && !activityLoaded.copyright) { activityLoaded.copyright = true; loadCopyright() }
  if (tab === 'inquiry' && !activityLoaded.inquiry) { activityLoaded.inquiry = true; loadInquiries() }
})
async function loadAssets() {
  assetPending.value = true
  videoPending.value = true
  const id = route.params.id
  const [characterResult, ledgerResult, videoResult, blueprintResult] = await Promise.allSettled([
    listWorkCharacters(id),
    getWorkLedger(id),
    api.value.getVideoCollection(id),
    api.value.getWorkBlueprint(id).catch(() => null)
  ])
  characters.value = characterResult.status === 'fulfilled' ? characterResult.value || [] : []
  const ledger = ledgerResult.status === 'fulfilled' ? ledgerResult.value || {} : {}
  const blueprint = ledgerToBlueprint(ledger)
  props.value = blueprint.items || []
  ledgerItems.value = ledgerLines(ledger.items)
  ledgerBlueprint.value = blueprint
  // 合集接口按 workId 返回该作品的成片，并带 sourceStoryboardId / chapterTitle 用于关联分镜。
  const collection = videoResult.status === 'fulfilled' ? videoResult.value : null
  videos.value = collection?.videos || []
  const session = blueprintResult.status === 'fulfilled' ? blueprintResult.value : null
  const snapshot = session?.blueprint
  introSnapshot.value = snapshot ? { logline: snapshot.storyCore?.logline, coreConflict: snapshot.storyCore?.coreConflict, narrativeStyle: snapshot.storyCore?.narrativeStyle, contentBoundary: snapshot.storyCore?.contentBoundary } : null
  assetPending.value = false
  videoPending.value = false
}
async function load() {
  pending.value = true; error.value = ''
  const id = route.params.id
  // 作品主详情与分镜/审核/资产同时并发，拿到作品主体后立即渲染页面，附属分区渐进填充。
  const detailPromise = api.value.getWork(id, { includeChapterContent: false })
  const secondaryPromise = Promise.allSettled([loadReviews(), loadStoryboards(), loadAssets()])
  try {
    const detail = await detailPromise
    work.value = detail.work
    coverFailed.value = false
    chapters.value = detail.chapters || []
    latestReview.value = detail.latestReview
    pending.value = false
    await secondaryPromise
  }
  catch (failure) { error.value = failure.message || '作品加载失败'; await handleError(failure) }
  finally { pending.value = false }
}
async function toggleShelf() {
  if (!reviewApproved.value || shelfing.value) return
  if (!onShelf.value && pricingBlock.value) { ElMessage.warning(pricingBlock.value); return }
  const nextStatus = onShelf.value ? 'off_shelf' : 'on_shelf'
  const action = nextStatus === 'on_shelf' ? '上架到书城' : '下架作品'
  try { await ElMessageBox.confirm(nextStatus === 'on_shelf' ? '审核已通过。确认后作品才会展示在书城，是否继续？' : '下架后读者将暂时无法在书城看到该作品，是否继续？', action, { confirmButtonText: '确认', cancelButtonText: '取消', type: nextStatus === 'on_shelf' ? 'success' : 'warning' }) } catch { return }
  shelfing.value = true
  try {
    await changeShelfStatus(work.value.workId, nextStatus)
    if (work.value) work.value.shelfStatus = nextStatus
    ElMessage.success(nextStatus === 'on_shelf' ? '作品已上架到书城' : '作品已下架')
  }
  catch (failure) { await handleError(failure) }
  finally { shelfing.value = false }
}
async function loadStoryboards() {
  storyboardLoading.value = true
  storyboardError.value = ''
  try {
    const result = await listWorkStoryboards(route.params.id)
    storyboards.value = Array.isArray(result) ? result : result?.list || result?.rows || []
  } catch (failure) {
    // 分镜接口尚未接入时保留目录和空状态，不影响作品与章节主流程。
    storyboards.value = []
    storyboardError.value = failure?.message || '分镜目录加载失败'
  } finally {
    storyboardLoading.value = false
  }
}
function studioPath(query) { return `/works/${work.value.workId}/studio?${new URLSearchParams(query)}` }
// 「编辑」直接进创作工作台：作品设置、章节/分镜编辑与试读开关都在工作台里完成。
function editWork() {
  if (!work.value) return
  return router.push(studioPath({ view: 'outline' }))
}
function nextChapterNo() {
  return Math.max(0, ...chapters.value.map(chapter => Number(chapter.chapterNo) || 0)) + 1
}
// 先建好空白章再进工作台：显式建章不会触发 AI 生成，也不会因防抖/连点重复创建。
async function editChapter(chapter) {
  if (!editable.value || creating.value) return
  if (chapter?.chapterNo) return router.push(studioPath({ view: 'chapter', chapter: String(chapter.chapterNo), tab: 'text' }))
  const nextNo = nextChapterNo()
  creating.value = true
  try {
    const created = await api.value.saveChapter(work.value.workId, { chapterNo: nextNo, chapterTitle: `第 ${nextNo} 章`, content: '', summary: '' })
    if (!created?.chapterId) throw new Error('新建章节响应缺少编号')
    return await router.push(studioPath({ view: 'chapter', chapter: String(nextNo), tab: 'text' }))
  } catch (failure) {
    await handleError(failure)
  } finally {
    creating.value = false
  }
}
async function editStoryboard() {
  if (!editable.value || creating.value) return
  const last = Math.max(0, ...chapters.value.map(chapter => Number(chapter.chapterNo) || 0))
  if (last > 0) return router.push(studioPath({ view: 'chapter', chapter: String(last), tab: 'storyboard' }))
  creating.value = true
  try {
    const created = await api.value.saveChapter(work.value.workId, { chapterNo: 1, chapterTitle: '第 1 章', content: '', summary: '' })
    if (!created?.chapterId) throw new Error('新建章节响应缺少编号')
    return await router.push(studioPath({ view: 'chapter', chapter: '1', tab: 'storyboard' }))
  } catch (failure) {
    await handleError(failure)
  } finally {
    creating.value = false
  }
}
async function submit() {
  if (!editable.value || submitting.value) return
  try { await ElMessageBox.confirm('提交后作品将进入审核，期间暂不可编辑。', '提交审核', { confirmButtonText: '确认提交', cancelButtonText: '继续编辑' }) } catch { return }
  submitting.value = true
  try {
    await api.value.submitWork(work.value.workId)
    if (work.value) work.value.status = 'reviewing'
    ElMessage.success('已提交审核')
    loadReviews()
  }
  catch (failure) { await handleError(failure) }
  finally { submitting.value = false }
}
async function showVersions() {
  versionsVisible.value = true; versionLoading.value = true; versionError.value = ''; versions.value = []
  try { versions.value = await api.value.listVersions(work.value.workId) }
  catch (failure) { versionError.value = failure.message; await handleError(failure) }
  finally { versionLoading.value = false }
}
onMounted(load)
</script>

<style scoped>
.detail-page .detail-top { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.detail-page .detail-top .head-actions { margin-left: auto; }
.detail-page .detail-top .btn { display: inline-flex; align-items: center; gap: 5px; }
.detail-page .detail-top .btn.danger-text { color: var(--cinnabar); }
.detail-page .detail-top .btn.danger-text:hover:not(:disabled) { border-color: var(--cinnabar); }
.detail-title { overflow-wrap: anywhere; }
.detail-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
}
.detail-heading > * {
  min-width: 0;
  max-width: 100%;
}
.detail-status {
  box-sizing: border-box;
  width: fit-content;
  padding: 3px 8px;
  font-weight: 600;
  line-height: 1.4;
  white-space: normal;
  overflow-wrap: anywhere;
}
.side-card .rows { display: grid; gap: 9px; margin: 0; padding: 0; }
.side-card .rows > div { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0; padding: 0 0 8px; border: 0; border-bottom: 1px solid var(--rule); background: none; font-size: 13px; }
.side-card .rows > div:last-child { padding-bottom: 0; border-bottom: 0; }
.side-card .rows dt { color: var(--ink-3); }
.side-card .rows dd { margin: 0; color: var(--ink); text-align: right; font-variant-numeric: tabular-nums; }
.side-card .rows dd.ok { color: var(--bamboo); }
.side-card .rows dd.off { color: var(--ink-3); }
.side-summary { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 0; }
.side-summary > div { padding: 0 !important; border: 0; }
.side-summary dt { font-size: 12px; color: var(--ink-3); }
.side-summary dd { margin: 4px 0 0; font-family: var(--serif); font-size: 17px; }
.side-summary dd small { font-family: var(--sans); font-size: 12px; color: var(--ink-3); }
.side-card .section-actions { margin: 16px 0 0; }
.side-card .cost { margin: 10px 0 0; }
.side-card .timeline { margin-top: 4px; }
.side-card .shelf-action { margin-top: 14px; }
.side-card .note { margin-bottom: 0; }
/* 作品动态：状态卡下方接 tab 切换的四类记录，tab 条与页面级 .tabs 同款 */
.activity-card .activity-tabs { margin-top: 2px; }
.activity-tabs { margin: 0 0 12px; gap: 16px; }
.activity-tabs button { font-size: 13px; }
.activity-card .load-state { padding: 14px 0; }
.activity-card .timeline { max-height: 320px; overflow-y: auto; }
/* 资产详情 / 视频详情：与章节目录同级，tab 条沿用 .tabs */
.asset-tabs { margin: 0 0 12px; gap: 18px; }
.asset-tabs button { font-size: 13px; }
.asset-scroll { max-height: 420px; overflow-y: auto; padding-right: 4px; scrollbar-width: thin; scrollbar-color: var(--rule-2) transparent; }
.asset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
.asset-card-item { display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 12px; padding: 12px; border: 1px solid var(--rule); border-radius: 10px; background: var(--paper-2); }
.asset-avatar { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 50%; overflow: hidden; background: linear-gradient(160deg, #24313d, #101820); color: rgb(255 255 255 / .6); font-family: var(--serif); font-size: 19px; }
.asset-avatar img { width: 100%; height: 100%; object-fit: cover; }
.asset-mark { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 10px; border: 1px solid var(--rule); background: var(--paper); font-family: var(--serif); font-size: 19px; color: var(--ink-2); }
.asset-copy { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.asset-copy b { font-family: var(--serif); font-size: 15px; }
.asset-copy b em { font-style: normal; color: var(--ink-3); font-size: 12px; }
.asset-kind { font-size: 12px; color: var(--ink-3); }
.asset-copy p { margin: 0; font-size: 13px; line-height: 1.7; color: var(--ink-2); display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.asset-rows { display: flex; flex-direction: column; gap: 8px; }
.asset-row { padding: 9px 12px; border: 1px solid var(--rule); border-radius: 8px; background: var(--paper-2); font-size: 13px; }
.asset-rows-dl { gap: 9px; }
.asset-empty { margin: 0; padding: 22px 0; color: var(--ink-3); font-size: 13px; text-align: center; }
.video-asset-grid { grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
.asset-card-item.video-asset { grid-template-columns: 110px minmax(0, 1fr); align-items: start; }
.video-asset .video-thumb { display: grid; place-items: center; width: 110px; aspect-ratio: 16 / 9; padding: 0; border: 0; border-radius: 8px; overflow: hidden; background: linear-gradient(160deg, #24313d, #101820); cursor: pointer; }
.video-asset .video-thumb video, .video-asset .video-thumb img { width: 100%; height: 100%; object-fit: cover; }
.video-asset .video-thumb .thumb-glyph { color: rgb(255 255 255 / .45); font-family: var(--serif); font-size: 20px; }
.video-asset-title { cursor: pointer; }
.video-asset-title:hover { color: var(--indigo); }
.video-asset-tags { display: flex; flex-wrap: wrap; gap: 6px; }
/* 作品简介：正文下方补作品设定（核心冲突 / 叙事风格 / 内容边界） */
.intro-facts { display: grid; gap: 6px; margin: 10px 0 0; padding: 10px 12px; border-left: 2px solid var(--rule-2); background: var(--paper-2); }
.intro-facts > div { display: flex; gap: 10px; font-size: 12.5px; line-height: 1.7; }
.intro-facts dt { flex: none; width: 64px; color: var(--ink-3); }
.intro-facts dd { margin: 0; color: var(--ink-2); }
</style>
