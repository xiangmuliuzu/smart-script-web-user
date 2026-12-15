<template>
  <div class="work-page video-create-page">
    <header class="create-bar">
      <button type="button" class="btn quiet sm" @click="goList">← 返回视频合集</button>
      <span class="cost">{{ createBarNote }}</span>
      <button v-if="mode === 'ai' && createMode" type="button" class="btn quiet sm" @click="resetCreateMode">换一种创作方式</button>
    </header>

    <ol v-if="steps.length && createMode !== 'prompt'" class="video-steps" :style="{ '--step-count': steps.length }" :aria-label="mode === 'upload' ? '上传步骤' : '生成步骤'">
      <li v-for="(item, index) in steps" :key="item.key" :data-state="stepState(index + 1)" :aria-current="step === index + 1 ? 'step' : null">
        <span class="step-no" aria-hidden="true">{{ step > index + 1 ? '✓' : index + 1 }}</span>
        <span class="step-copy"><b>{{ item.label }}</b><small>{{ item.note }}</small></span>
      </li>
    </ol>

    <section v-if="mode === 'ai' && !createMode" class="create-step" aria-label="选择创作方式">
      <header class="step-head">
        <h1>选择创作方式</h1>
        <p>可以从已有剧本的分镜生成视频，也可以不依赖任何剧本、分镜与资产，只写提示词自由创作。</p>
      </header>
      <div class="mode-picks">
        <button type="button" class="mode-pick" @click="chooseMode('storyboard')">
          <b>从现有分镜创作</b>
          <small>选择剧本与分镜，沿用分镜原文、章节与人物资产生成视频，归入作品合集。</small>
          <span class="mode-tag">按镜头生成视频</span>
        </button>
        <button type="button" class="mode-pick" @click="chooseMode('prompt')">
          <b>自己创作</b>
          <small>不使用剧本、分镜与人物资产，只按你写的提示词生成一条独立成片。</small>
          <span class="mode-tag">只提供提示词</span>
        </button>
      </div>
    </section>

    <section v-else-if="step === 1 && (mode === 'upload' || createMode === 'storyboard')" class="create-step" aria-label="选择剧本">
      <header class="step-head">
        <h1>{{ mode === 'upload' ? '选择要归入的剧本' : '选择要改编的剧本' }}</h1>
        <p>{{ mode === 'upload' ? '上传的成片会归入这部剧本的视频合集，与其他视频一起管理、审核与发布。' : '视频从剧本的一个分镜生成；同一部剧本的视频会归入同一个合集，合集只做归集，不参与审核与发布。' }}</p>
      </header>
      <div class="step-tools">
        <input v-model="workKeyword" class="step-search" type="search" placeholder="搜索剧本名称或简介" aria-label="搜索剧本" />
        <span class="cost">{{ filteredWorks.length }} 部可选剧本</span>
      </div>
      <LoadState :pending="pending" :error="error" :retry="load" />
      <template v-if="!pending && !error">
        <div v-if="filteredWorks.length" class="pick-grid">
          <button v-for="work in filteredWorks" :key="work.workId" type="button" class="pick-card" @click="pickWork(work)">
            <span class="pick-cover" aria-hidden="true">{{ work.title?.slice(0, 1) }}</span>
            <span class="pick-copy">
              <span class="pick-title">《{{ work.title }}》</span>
              <small class="pick-meta">{{ words(work.wordCount) }} · 更新于 {{ dateText(work.updateTime).slice(5) }}</small>
              <span class="pick-summary">{{ work.summary || '尚未填写简介。' }}</span>
            </span>
          </button>
        </div>
        <LoadState v-else empty :empty-text="works.length ? '没有找到符合当前搜索的剧本。' : '你还没有剧本，先去创作一部剧本再来生成视频。'">
          <button v-if="!works.length" type="button" class="btn sm" @click="router.push('/works/create')">去创作剧本</button>
        </LoadState>
      </template>
    </section>

    <section v-else-if="step === 1 && createMode === 'prompt'" class="prompt-studio" aria-label="提示词制作视频">
      <header class="prompt-intro">
        <span class="prompt-eyebrow">AI VIDEO STUDIO <span> / </span> 自由创作</span>
        <h1>你的想象，<span>从这里变成画面。</span></h1>
        <p>用一段文字描述脑海中的场景，生成属于你的独立视频。</p>
      </header>
      <form class="prompt-composer" novalidate @submit.prevent="submitPrompt">
        <div class="composer-heading">
          <div><span class="composer-icon" aria-hidden="true">✦</span><b>描述你的画面</b></div>
          <span class="composer-type">文字生成视频</span>
        </div>
        <div v-if="styleTemplates.length" class="style-picks">
          <label class="style-select-row">
            <span class="style-picks-label">风格模板</span>
            <select v-model="selectedStyleId" aria-label="风格模板" @change="onStylePicked">
              <option value="">不使用模板</option>
              <option v-for="item in styleTemplates" :key="item.id" :value="item.id">{{ item.name }}{{ item.summary ? ` — ${item.summary}` : '' }}</option>
            </select>
            <small class="field-hint">点选套用，下面的提示词可以继续修改</small>
          </label>
        </div>
        <label class="prompt-input">
          <span class="sr-only">创作提示词</span>
          <textarea v-model="form.prompt" rows="4" maxlength="700" required placeholder="描述你想看到的画面，例如：雨夜的旧城街口，镜头缓慢推近一位撑伞的女子，霓虹倒映在积水里，色调偏冷。" aria-label="创作提示词" />
        </label>
        <div class="composer-hint"><span>试着描述主体、场景、动作和镜头，让画面更贴近你的想象</span><span>{{ form.prompt.length }}/700</span></div>
        <div class="composer-controls">
          <label class="model-control">
            <span>生成模型</span>
            <select v-if="models.length" v-model="selectedModel" aria-label="生成模型">
              <option v-for="item in models" :key="item.modelKey" :value="item.modelKey">{{ item.displayName }}{{ item.isDefault ? '（默认）' : '' }}</option>
            </select>
            <span v-else class="model-fallback">平台默认模型</span>
          </label>
          <button type="submit" class="generate-button" :disabled="submitting || !form.prompt.trim() || !canCreate">{{ submitting ? '生成中…' : '生成视频' }} <span aria-hidden="true">↗</span></button>
        </div>
        <div class="model-info" role="status">
          <template v-if="activeModel">
            <span>{{ activeModel.durationSeconds ? `时长 ${activeModel.durationSeconds} 秒` : '时长由模型默认设置（多为 5 秒）' }}</span>
            <span v-if="activeModel.freeQuota">免费额度：{{ activeModel.freeQuota }}</span>
            <span v-if="activeModel.priceNote">计费：{{ activeModel.priceNote }}</span>
          </template>
          <span v-else>{{ modelsError || '暂无可选模型，将使用平台默认模型生成。' }}</span>
        </div>
        <p v-if="submitError" class="note bad" role="alert">{{ submitError }}</p>
        <p v-if="!canCreate" class="prompt-permission">当前账号暂无创作权限。</p>
      </form>

      <div class="prompt-bottom">
        <details class="video-details">
          <summary><span><b>作品信息</b><small>选填，可为视频添加名称和简介</small></span><span class="details-toggle" aria-hidden="true">＋</span></summary>
          <div class="details-fields">
            <label><span>视频名称</span><input v-model="form.title" maxlength="100" placeholder="留空则使用「AI 创作视频」" /></label>
            <label><span>简介</span><textarea v-model="form.summary" rows="3" maxlength="500" placeholder="一句话介绍这条视频。" /></label>
          </div>
        </details>
        <div class="prompt-guide"><span class="guide-icon" aria-hidden="true">✧</span><div><b>创作小提示</b><p>不关联剧本、分镜与人物资产。生成后可在视频详情中查看进度，并按现有流程提交审核、发布。</p></div></div>
      </div>
    </section>

    <section v-else-if="step === 2 && mode === 'ai'" class="create-step" aria-label="选择分镜">
      <header class="step-head">
        <h1>选择一个分镜</h1>
        <p>每条视频只对应一个分镜，生成后单独提交审核、单独发布；再取其他分镜可以继续生成同合集里的新视频。</p>
      </header>
      <p class="step-linked">关联剧本《{{ selectedWork?.title }}》</p>
      <LoadState :pending="storyboardsPending" :error="storyboardsError" :retry="loadStoryboards" />
      <template v-if="!storyboardsPending && !storyboardsError">
        <div v-if="storyboards.length" class="storyboard-picks">
          <button
            v-for="row in storyboards"
            :key="row.storyboardId"
            type="button"
            class="storyboard-pick"
            :aria-pressed="String(selectedId) === String(row.storyboardId)"
            :data-selected="String(selectedId) === String(row.storyboardId)"
            @click="selectStoryboard(row)"
          >
            <span class="pick-head">
              <b>{{ row.chapterTitle || (row.chapterNo ? `第 ${row.chapterNo} 章` : '未命名分镜') }}</b>
              <span class="pick-tags">{{ words(row.wordCount) }} · {{ storyboardStatus(row.status) }}</span>
            </span>
            <span class="pick-body">{{ preview(row.content) }}</span>
          </button>
        </div>
        <LoadState v-else empty empty-text="这部剧本还没有分镜，先去创作工作台生成分镜再来。">
          <button type="button" class="btn sm" @click="goStoryboard">去写分镜</button>
        </LoadState>
      </template>
      <footer class="step-foot">
        <span class="cost">{{ selected ? `已选「${selected.chapterTitle || '未命名分镜'}」，下一步选择镜头` : '请选择一个分镜继续。' }}</span>
        <div class="step-actions">
          <button type="button" class="btn quiet" @click="step = 1">上一步</button>
          <button type="button" class="btn" :disabled="!selected" @click="toShots">下一步：选择镜头</button>
        </div>
      </footer>
    </section>

    <section v-else-if="step === 3 && mode === 'ai'" class="create-step" aria-label="选择镜头">
      <header class="step-head">
        <h1>选择要生成的镜头</h1>
        <p>勾选需要的镜头（可多选），每个所选镜头生成一条视频；一个都不选 = 整段分镜生成一条视频。</p>
      </header>
      <p class="step-linked">关联剧本《{{ selectedWork?.title }}》 · 分镜「{{ selected?.chapterTitle || '未命名分镜' }}」</p>
      <div class="confirm-sheet">
        <div v-if="shotOptions.length" class="confirm-row">
          <span class="confirm-key" id="video-shot-scope-label">生成镜头</span>
          <div>
            <div class="shot-pick-head">
              <span v-if="selectedShots.length" class="confirm-note">已选 {{ selectedShots.length }} 个镜头 · 将生成 {{ selectedShots.length }} 条视频（每镜一条）</span>
              <span v-else class="confirm-note">不勾选任何镜头 = 整段分镜生成一条视频</span>
              <button type="button" class="btn sm ghost" :disabled="submitting" @click="toggleAllShots">{{ selectedShots.length === shotOptions.length ? '清空选择' : '全选所有镜头' }}</button>
            </div>
            <ul class="shot-pick-list" aria-labelledby="video-shot-scope-label">
              <li v-for="shot in shotOptions" :key="shot.no">
                <label class="shot-pick" :title="shot.text">
                  <input type="checkbox" :value="shot.no" v-model="selectedShots" :disabled="submitting" />
                  <b>镜头 {{ shot.no }}</b>
                  <span class="shot-pick-text">{{ shot.text }}</span>
                </label>
              </li>
            </ul>
          </div>
        </div>
        <p v-else class="confirm-note">这段分镜没有可识别的镜头行，将按整段分镜生成一条视频。</p>
        <footer class="step-foot">
          <span class="cost">{{ selectedShots.length > 1 ? `已选 ${selectedShots.length} 个镜头 · 将生成 ${selectedShots.length} 条视频` : selectedShots.length === 1 ? '已选 1 个镜头 · 将生成 1 条视频' : '未选镜头 · 整段分镜生成 1 条视频' }}</span>
          <div class="step-actions">
            <button type="button" class="btn quiet" @click="step = 2">上一步：选择分镜</button>
            <button type="button" class="btn" :disabled="!selected" @click="toConfirm">下一步：确认生成</button>
          </div>
        </footer>
      </div>
    </section>

    <section v-else-if="step === 2 && mode === 'upload'" class="create-step" aria-label="上传成片">
      <header class="step-head">
        <h1>上传成片</h1>
        <p>支持 mp4、mov、m4v、webm、avi，单个文件不超过 500MB；上传后进入这个剧本的视频合集，可直接提交审核。</p>
      </header>
      <p class="step-linked">关联剧本《{{ selectedWork?.title }}》</p>
      <form class="confirm-sheet" novalidate @submit.prevent="submitUpload">
        <div class="confirm-row">
          <span class="confirm-key">视频文件 <em aria-hidden="true">*</em></span>
          <label class="upload-drop" :data-filled="!!uploadFile" @dragover.prevent @drop.prevent="pickUpload">
            <input type="file" accept=".mp4,.mov,.m4v,.webm,.avi" @change="pickUpload" />
            <template v-if="uploadFile">
              <b>{{ uploadFile.name }}</b>
              <small>{{ formatSize(uploadFile.size) }}{{ uploadDuration ? ` · ${uploadDuration} 秒` : '' }}</small>
            </template>
            <template v-else>
              <b>点击选择视频文件</b>
              <small>也可以把文件拖到这里；单个文件 ≤ 500MB</small>
            </template>
          </label>
        </div>
        <label class="confirm-row">
          <span class="confirm-key">关联章节</span>
          <select v-model="selectedChapterId">
            <option :value="null">不关联章节</option>
            <option v-for="chapter in chapters" :key="chapter.chapterId" :value="chapter.chapterId">{{ chapter.chapterTitle || `第 ${chapter.chapterNo} 章` }}</option>
          </select>
          <small v-if="chaptersPending" class="field-hint">章节加载中…</small>
          <small v-else-if="chaptersError" class="field-hint">{{ chaptersError }}</small>
          <small v-else-if="!chapters.length" class="field-hint">这部剧本还没有章节，可以先不关联。</small>
        </label>
        <label class="confirm-row">
          <span class="confirm-key">视频名称</span>
          <input v-model="form.title" maxlength="100" placeholder="留空时使用文件名" aria-label="视频名称" />
        </label>
        <label class="confirm-row">
          <span class="confirm-key">简介</span>
          <textarea v-model="form.summary" rows="4" maxlength="500" placeholder="一句话介绍这条视频。" aria-label="简介" />
        </label>
        <p v-if="submitError" class="note bad" role="alert">{{ submitError }}</p>
        <footer class="step-foot">
          <span class="cost">{{ uploadFile ? `${formatSize(uploadFile.size)} · 直接归入合集` : '请选择视频文件继续。' }}</span>
          <div class="step-actions">
            <button type="button" class="btn quiet" :disabled="submitting" @click="step = 1">上一步</button>
            <button type="submit" class="btn" :disabled="submitting || !uploadFile">{{ submitting ? '上传中…' : '上传成片' }}</button>
          </div>
        </footer>
      </form>
    </section>

    <section v-else class="create-step" aria-label="确认生成">
      <header class="step-head">
        <h1>确认生成</h1>
        <p>生成后进入这个剧本的视频合集；视频生成完成后才能提交审核。</p>
      </header>
      <p class="step-linked">关联剧本《{{ selectedWork?.title }}》 · 分镜「{{ selected?.chapterTitle || '未命名分镜' }}」</p>
      <form class="confirm-sheet" novalidate @submit.prevent="onConfirmSubmit">
        <div class="confirm-tabs" role="tablist" aria-label="确认页页次">
          <button v-for="(label, index) in confirmPages" :key="label" type="button" role="tab" class="confirm-tab" :class="{ active: confirmPage === index }" :aria-selected="confirmPage === index" :disabled="submitting" @click="confirmPage = index">{{ label }}</button>
        </div>
        <template v-if="confirmPage === 0">
        <label class="confirm-row">
          <span class="confirm-key">视频名称 <em aria-hidden="true">*</em></span>
          <input v-model="form.title" maxlength="100" required placeholder="默认沿用分镜所属章节标题" aria-label="视频名称" />
        </label>
        <label class="confirm-row">
          <span class="confirm-key">简介</span>
          <textarea v-model="form.summary" rows="4" maxlength="500" placeholder="一句话介绍这条视频。" aria-label="简介" />
        </label>
        </template>
        <template v-if="confirmPage === 1">
        <div class="confirm-row confirm-cast">
          <span class="confirm-key">出镜人物</span>
          <div class="cast-pick">
            <p v-if="charactersPending" class="confirm-note">正在加载作品人物…</p>
            <p v-else-if="!characters.length" class="confirm-note">这部作品还没有人物资产，可先在工作台的「资产信息」里补充。</p>
            <div v-else class="cast-picks" role="group" aria-label="出镜人物">
              <label v-for="character in characters" :key="character.characterId" class="cast-pick-row" :data-checked="form.characterIds.includes(character.characterId)">
                <input v-model="form.characterIds" type="checkbox" :value="character.characterId" :disabled="submitting" />
                <span class="cast-avatar" aria-hidden="true">
                  <img v-if="characterAvatar(character)" :src="characterAvatar(character)" :alt="character.name" loading="lazy" @error="dropAvatar(character)" />
                  <template v-else>{{ (character.name || '?').slice(0, 1) }}</template>
                </span>
                <span class="cast-copy">
                  <span class="cast-name">{{ character.name }}</span>
                  <small>{{ character.alias || roleLabel(character.roleType) }}</small>
                </span>
              </label>
            </div>
            <button v-if="characters.length" type="button" class="btn sm ghost cast-pick-all" :disabled="submitting" @click="toggleAllCast">{{ form.characterIds.length === characters.length ? '取消全选' : '全选' }}</button>
          </div>
        </div>
        <div class="confirm-row confirm-props">
          <span class="confirm-key">出境道具</span>
          <div class="cast-pick">
            <p v-if="itemsPending" class="confirm-note">正在加载作品道具…</p>
            <p v-else-if="!workItems.length" class="confirm-note">这部作品还没有道具资产，可先在工作台的「资产信息」里补充。</p>
            <div v-else class="cast-picks" role="group" aria-label="出境道具">
              <label v-for="entry in workItems" :key="entry.name" class="cast-pick-row" :data-checked="form.itemNames.includes(entry.name)">
                <input v-model="form.itemNames" type="checkbox" :value="entry.name" :disabled="submitting" />
                <span class="cast-avatar" aria-hidden="true">
                  <img v-if="entry.image && !propImageFailed[entry.name]" :src="avatarUrl(entry.image)" :alt="entry.name" loading="lazy" @error="propImageFailed[entry.name] = true" />
                  <template v-else>{{ entry.name.slice(0, 1) }}</template>
                </span>
                <span class="cast-copy"><span class="cast-name">{{ entry.name }}</span></span>
              </label>
            </div>
            <button v-if="workItems.length" type="button" class="btn sm ghost cast-pick-all" :disabled="submitting" @click="toggleAllProps">{{ form.itemNames.length === workItems.length ? '取消全选' : '全选' }}</button>
          </div>
        </div>
        </template>
        <template v-if="confirmPage === 2">
        <div class="confirm-row confirm-style">
          <span class="confirm-key">风格模板 <small class="field-hint">点选套用，下面的生成提示词可以继续修改</small></span>
          <select v-model="selectedStyleId" aria-label="风格模板" @change="onStylePicked">
            <option value="">不使用模板</option>
            <option v-for="item in styleTemplates" :key="item.id" :value="item.id">{{ item.name }}{{ item.summary ? ` — ${item.summary}` : '' }}</option>
          </select>
        </div>
        <label class="confirm-row">
          <span class="confirm-key">生成提示词</span>
          <textarea v-model="form.prompt" rows="4" maxlength="700" placeholder="按这一镜的画面、动作、运镜写；留空则用分镜原文自动生成。" aria-label="生成提示词" />
        </label>
        <div class="confirm-row">
          <span class="confirm-key">生成模型</span>
          <div v-if="models.length" class="model-picks" role="radiogroup" aria-label="生成模型">
            <button
              v-for="item in models"
              :key="item.modelKey"
              type="button"
              class="model-pick"
              role="radio"
              :aria-checked="selectedModel === item.modelKey"
              :data-selected="selectedModel === item.modelKey"
              @click="selectedModel = item.modelKey"
            >
              <span class="model-head">
                <b>{{ item.displayName }}</b>
                <span v-if="item.isDefault" class="model-chip">默认</span>
              </span>
              <small class="model-key">{{ item.modelKey }}</small>
              <span class="model-meta">
                <span v-if="item.freeQuota">免费额度：{{ item.freeQuota }}</span>
                <span v-if="item.priceNote">计费：{{ item.priceNote }}</span>
                <span>时长：{{ item.durationSeconds ? item.durationSeconds + ' 秒' : '上游默认（多为 5 秒）' }}</span>
              </span>
            </button>
          </div>
          <p v-else class="confirm-note">{{ modelsError || '暂无可选模型，将使用平台默认模型生成。' }}</p>
        </div>
        <div class="confirm-row">
          <span class="confirm-key">来源分镜</span>
          <p class="confirm-note">{{ words(selected?.wordCount) }} · {{ storyboardStatus(selected?.status) }} · {{ preview(selected?.content).slice(0, 80) }}{{ preview(selected?.content).length > 80 ? '…' : '' }}</p>
        </div>
        </template>
        <p v-if="submitError" class="note bad" role="alert">{{ submitError }}</p>
        <footer class="step-foot">
          <span class="cost">{{ selectedShots.length > 1 ? `${selectedShots.length} 条视频 · 每个所选镜头生成一条` : '1 条视频 · 由所选分镜生成' }}{{ selectedModelName ? ` · ${selectedModelName}` : '' }}</span>
          <div class="step-actions">
            <button type="button" class="btn quiet" :disabled="submitting" @click="prevConfirmPage">上一步</button>
            <button v-if="confirmPage < 2" type="button" class="btn" :disabled="submitting" @click="nextConfirmPage">下一步</button>
            <button v-else type="submit" class="btn" :disabled="submitting || !canCreate">{{ submitting ? submitProgress || '生成中…' : '生成视频' }}</button>
          </div>
        </footer>
      </form>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { usePortal } from '../../../utils/portal.js'
import { friendlyErrorMessage } from '../../../utils/friendly-error.js'
import { dateText, words } from '../../../utils/creator.js'
import { documentText } from '../../../utils/document.js'
import { videoStyleTemplates as builtinVideoStyleTemplates } from '../../../utils/video.js'
import { avatarUrl } from '../../../utils/avatarUrl.js'
import { parseStoryboardShotTexts } from '../../../utils/blueprint.js'
import LoadState from '../../../components/LoadState.vue'

const { api, canCreate, handleError } = usePortal()
const route = useRoute()
const router = useRouter()
const mode = ref(route.query.mode === 'upload' ? 'upload' : 'ai')
// AI 创作的两种方式：storyboard 沿用现有分镜，prompt 只写提示词自由创作。
const createMode = ref('')
const steps = computed(() => {
  if (mode.value === 'upload') {
    return [
      { key: 'script', label: '选择剧本', note: '归入剧本合集' },
      { key: 'upload', label: '上传成片', note: '本地视频文件' }
    ]
  }
  if (!createMode.value) return []
  if (createMode.value === 'prompt') {
    return [{ key: 'prompt', label: '写提示词', note: '不占用剧本与分镜' }]
  }
  return [
    { key: 'script', label: '选择剧本', note: '从已有剧本出发' },
    { key: 'storyboard', label: '选择分镜', note: '每段分镜含多个镜头' },
    { key: 'shots', label: '选择镜头', note: '可多选 · 每镜一条视频' },
    { key: 'confirm', label: '确认生成', note: '归入作品合集' }
  ]
})
const createBarNote = computed(() => {
  if (mode.value === 'upload') return '上传自己的成片，归入剧本合集'
  if (createMode.value === 'prompt') return '自由创作：只用提示词，不关联剧本与分镜'
  if (createMode.value === 'storyboard') return '一个镜头生成一条视频，也可整段分镜生成'
  return '选择创作方式：现有分镜，或只写提示词'
})
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024
const works = ref([])
const pending = ref(true)
const error = ref('')
const workKeyword = ref('')
const workId = ref(null)
const selectedWork = ref(null)
const storyboards = ref([])
const storyboardsPending = ref(false)
const storyboardsError = ref('')
const selectedId = ref(null)
const chapters = ref([])
const chaptersPending = ref(false)
const chaptersError = ref('')
const selectedChapterId = ref(null)
const step = ref(1)
const form = reactive({ title: '', summary: '', prompt: '', characterIds: [], itemNames: [] })
// 确认生成三页：名称与简介 → 出境人物与道具 → 风格、提示词与模型。
const confirmPages = ['1 · 名称与简介', '2 · 出镜人物与道具', '3 · 风格与模型']
const confirmPage = ref(0)
const characters = ref([])
const charactersPending = ref(false)
const roleLabels = { lead: '主角', supporting: '配角', guest: '客串' }
const roleLabel = role => roleLabels[role] || '角色'
const avatarFailed = reactive({})
// 角色表的 avatarUrl 只来自单独上传的头像；三视图生成图在作品资料里，按名字合并进来展示。
const blueprintCharImages = ref({})
const characterAvatar = character => {
  if (avatarFailed[character.characterId]) return ''
  return avatarUrl(character.avatarUrl) || avatarUrl(blueprintCharImages.value[character.name] || '')
}
function dropAvatar(character) { avatarFailed[character.characterId] = true }
const styleTemplates = ref(builtinVideoStyleTemplates.map(item => ({ ...item })))
async function loadStyleTemplates() {
  try {
    const rows = (await api.value.listVideoStyleTemplates())
      .map(row => ({ id: String(row.templateId ?? row.templateName), name: row.templateName, summary: row.summary || '', prompt: row.prompt || '' }))
      .filter(row => row.name && row.prompt)
    if (rows.length) styleTemplates.value = rows
  } catch { /* 接口不可用时保留内置模板 */ }
}
// 模板改下拉选项：选中即套用进提示词（提示词仍可继续改）。
const selectedStyleId = ref('')
function onStylePicked() {
  const item = styleTemplates.value.find(row => String(row.id) === String(selectedStyleId.value))
  if (item) applyStyleTemplate(item)
}
function applyStyleTemplate(item) {
  const current = form.prompt.trim()
  const onlyStyle = !current || styleTemplates.value.some(row => row.prompt === current)
  if (onlyStyle) form.prompt = item.prompt
  else if (!current.includes(item.prompt)) form.prompt = `${item.prompt}\n${current}`.slice(0, 700)
}
function toggleAllCast() {
  form.characterIds = form.characterIds.length === characters.value.length ? [] : characters.value.map(item => item.characterId)
}
function toggleAllProps() {
  form.itemNames = form.itemNames.length === workItems.value.length ? [] : workItems.value.map(item => item.name)
}
const workItems = ref([])
const propImageFailed = reactive({})
const itemsPending = ref(false)
// 一次取作品资料：人物生成图按名字进头像表，道具带主视图/单图进选择列表。
async function loadBlueprintAssets() {
  if (!workId.value) return
  itemsPending.value = true
  try {
    const bp = await api.value.getWorkBlueprint(workId.value)
    const root = bp?.blueprint && typeof bp.blueprint === 'object' ? bp.blueprint : bp || {}
    let chars = Array.isArray(root.characters) ? root.characters : []
    let items = Array.isArray(root.items) ? root.items : []
    if (!chars.length || !items.length) {
      try {
        const parsed = JSON.parse(root.outputContent || bp?.outputContent || '{}')
        if (!chars.length) chars = Array.isArray(parsed.characters) ? parsed.characters : chars
        if (!items.length) items = Array.isArray(parsed.items) ? parsed.items : items
      } catch { /* 无结构化资料时保持空列表 */ }
    }
    const cmap = {}
    for (const entry of chars) {
      const name = (typeof entry === 'string' ? entry : entry?.name || '').trim()
      const image = entry?.portraitUrl || entry?.threeViewUrls?.front || entry?.imageUrl || ''
      if (name && image && !cmap[name]) cmap[name] = image
    }
    blueprintCharImages.value = cmap
    const seen = new Set()
    workItems.value = items.map(entry => ({
      name: (typeof entry === 'string' ? entry : entry?.name || '').trim(),
      image: entry?.threeViewUrls?.front || entry?.imageUrl || ''
    })).filter(entry => entry.name && !seen.has(entry.name) && seen.add(entry.name))
  } catch {
    workItems.value = []
    blueprintCharImages.value = {}
  } finally {
    itemsPending.value = false
  }
}
function nextConfirmPage() {
  if (confirmPage.value === 0 && !form.title.trim()) { submitError.value = '请填写视频名称。'; return }
  submitError.value = ''
  confirmPage.value = Math.min(2, confirmPage.value + 1)
}
function prevConfirmPage() {
  if (confirmPage.value > 0) confirmPage.value -= 1
  else step.value = 3
}
// 回车提交：前两页先翻页，第三页才真正生成。
function onConfirmSubmit() {
  if (confirmPage.value < 2) nextConfirmPage()
  else submit()
}
async function loadCharacters() {
  if (!workId.value) return
  charactersPending.value = true
  try {
    const rows = await api.value.listWorkCharacters(workId.value)
    characters.value = (Array.isArray(rows) ? rows : []).filter(item => item && item.characterId)
  } catch {
    characters.value = []
  } finally {
    charactersPending.value = false
  }
}
const models = ref([])
const modelsError = ref('')
const selectedModel = ref('')
const selectedModelName = computed(() => models.value.find(item => item.modelKey === selectedModel.value)?.displayName || '')
const activeModel = computed(() => models.value.find(item => item.modelKey === selectedModel.value))
const submitting = ref(false)
const submitError = ref('')
const uploadFile = ref(null)
const uploadDuration = ref(0)
const filteredWorks = computed(() => {
  const query = workKeyword.value.trim()
  if (!query) return works.value
  return works.value.filter(work => (work.title || '').includes(query) || (work.summary || '').includes(query))
})
const selected = computed(() => storyboards.value.find(row => String(row.storyboardId) === String(selectedId.value)) || null)
// 生成范围：勾选镜头（可多选）= 每镜一条视频；不勾选 = 整段分镜一条视频。
const selectedShots = ref([])
const submitProgress = ref('')
const shotOptions = computed(() => parseStoryboardShotTexts(selected.value?.content || '').map((text, index) => ({ no: index + 1, text })))
function toggleAllShots() {
  selectedShots.value = selectedShots.value.length === shotOptions.value.length
    ? []
    : shotOptions.value.map(item => item.no)
}
const stepState = index => (index < step.value ? 'done' : index === step.value ? 'active' : '')
const statusLabels = { ai_reviewing: 'AI审核中', pending: '待人工审核', approved: '审核通过', rejected: '审核驳回' }
const storyboardStatus = status => statusLabels[status] || '待审核'
const preview = content => documentText(content).replace(/\s+/g, ' ').trim()
function goList() { router.push('/works?module=videos') }
function goStoryboard() { router.push({ path: `/works/${workId.value}/studio`, query: { view: 'chapter', tab: 'storyboard' } }) }
function pickWork(work) {
  workId.value = work.workId
  selectedWork.value = work
  selectedId.value = null
  selectedChapterId.value = null
  chapters.value = []
  form.title = ''
  form.summary = ''
  form.prompt = ''
  form.characterIds = []
  form.itemNames = []
  characters.value = []
  workItems.value = []
  blueprintCharImages.value = {}
  confirmPage.value = 0
  submitError.value = ''
  step.value = 2
  loadCharacters()
  loadBlueprintAssets()
  if (mode.value === 'ai') loadStoryboards()
  else loadChapters()
}
function formatSize(bytes) {
  if (!bytes) return '0 B'
  if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB'
  return Math.max(1, Math.round(bytes / 1024)) + ' KB'
}
function pickUpload(event) {
  const file = event?.target?.files?.[0] || event?.dataTransfer?.files?.[0] || null
  if (event?.target?.value) event.target.value = ''
  if (!file) return
  if (!/\.(mp4|mov|m4v|webm|avi)$/i.test(file.name)) {
    submitError.value = '只支持 mp4、mov、m4v、webm、avi 格式的视频。'
    uploadFile.value = null
    uploadDuration.value = 0
    return
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    submitError.value = '视频文件不能超过 500MB。'
    uploadFile.value = null
    uploadDuration.value = 0
    return
  }
  uploadFile.value = file
  uploadDuration.value = 0
  submitError.value = ''
  if (!form.title.trim()) form.title = file.name.replace(/\.[^.]+$/, '').slice(0, 100)
  const probe = document.createElement('video')
  probe.preload = 'metadata'
  probe.onloadedmetadata = () => {
    if (Number.isFinite(probe.duration) && probe.duration > 0) uploadDuration.value = Math.round(probe.duration)
    URL.revokeObjectURL(probe.src)
  }
  probe.src = URL.createObjectURL(file)
}
function selectStoryboard(row) { selectedId.value = row.storyboardId; selectedShots.value = [] }
function chooseMode(kind) {
  createMode.value = kind
  step.value = 1
  confirmPage.value = 0
  submitError.value = ''
  form.title = ''
  form.summary = ''
  form.prompt = ''
}
function resetCreateMode() {
  createMode.value = ''
  step.value = 1
  workId.value = null
  selectedWork.value = null
  selectedId.value = null
  storyboards.value = []
  form.title = ''
  form.summary = ''
  form.prompt = ''
  form.characterIds = []
  form.itemNames = []
  workItems.value = []
  blueprintCharImages.value = {}
  confirmPage.value = 0
  submitError.value = ''
}
async function load() {
  pending.value = true; error.value = ''
  try { works.value = await api.value.listWorks() }
  catch (failure) { error.value = failure.message || '剧本加载失败'; await handleError(failure) }
  finally { pending.value = false }
}
async function loadStoryboards() {
  if (!workId.value) return
  storyboardsPending.value = true; storyboardsError.value = ''
  try {
    const result = await api.value.listWorkStoryboards(workId.value, { includeContent: true })
    const rows = Array.isArray(result) ? result : result?.list || result?.rows || []
    storyboards.value = rows.filter(row => row.storyboardId)
  } catch (failure) { storyboardsError.value = failure.message || '分镜加载失败'; await handleError(failure) }
  finally { storyboardsPending.value = false }
}
async function loadChapters() {
  if (!workId.value) return
  chaptersPending.value = true; chaptersError.value = ''
  try {
    const detail = await api.value.getWork(workId.value, { includeChapterContent: false })
    chapters.value = Array.isArray(detail?.chapters) ? detail.chapters.filter(chapter => chapter.chapterId) : []
  } catch (failure) {
    chapters.value = []
    chaptersError.value = failure.message || '章节加载失败'
    await handleError(failure)
  } finally { chaptersPending.value = false }
}
function toShots() {
  if (!selected.value) return
  step.value = 3
}
function toConfirm() {
  if (!selected.value) return
  if (!form.title.trim()) form.title = selected.value.chapterTitle || '分镜视频'
  confirmPage.value = 0
  step.value = 4
}
async function loadModels() {
  try {
    const rows = await api.value.listVideoModels()
    models.value = (Array.isArray(rows) ? rows : []).filter(item => item && item.modelKey)
    const preferred = models.value.find(item => item.isDefault) || models.value[0]
    if (preferred) selectedModel.value = preferred.modelKey
  } catch {
    modelsError.value = '模型列表加载失败，将使用平台默认模型生成。'
  }
}
async function submit() {
  const title = form.title.trim()
  if (!title) { submitError.value = '请填写视频名称。'; return }
  if (!selectedId.value) { submitError.value = '请先选择分镜。'; return }
  // 勾选多个镜头时逐镜生成（每镜一条）；多镜共用同一标题名 + 镜头后缀，避免重名分不清。
  const targets = selectedShots.value.length
    ? [...selectedShots.value].sort((a, b) => a - b)
    : [null]
  submitting.value = true; submitError.value = ''; submitProgress.value = ''
  let created = 0
  let firstCreated = null
  const failedShots = []
  let lastFailure = null
  try {
    for (let i = 0; i < targets.length; i += 1) {
      const no = targets[i]
      if (targets.length > 1) submitProgress.value = `生成中（${i}/${targets.length}）…`
      try {
        const result = await api.value.createVideo({
          storyboardId: selectedId.value,
          shotNo: no ?? undefined,
          title: targets.length > 1 && no ? `${title}·镜头${no}` : title,
          summary: form.summary.trim(),
          prompt: form.prompt.trim() || undefined,
          characterIds: form.characterIds.length ? form.characterIds : undefined,
          itemNames: form.itemNames.length ? form.itemNames : undefined,
          model: selectedModel.value || undefined
        })
        created += 1
        if (!firstCreated) firstCreated = result
      } catch (failure) {
        failedShots.push(no)
        lastFailure = failure
      }
    }
    if (created === 0) {
      submitError.value = friendlyErrorMessage({ status: lastFailure?.status, code: lastFailure?.code, message: lastFailure?.message, fallback: '视频生成失败，请稍后重试。' })
      await handleError(lastFailure)
    } else if (failedShots.length) {
      // 部分成功：停留本页，只保留失败镜头的勾选，直接重试不会重复生成已成功的镜头。
      selectedShots.value = failedShots.filter(Boolean)
      submitError.value = `已生成 ${created} 条视频，${failedShots.length} 个镜头失败：${lastFailure?.message || '请稍后重试'}。失败镜头已保持勾选，可直接重新提交。`
    } else {
      router.replace('/works/videos/' + firstCreated.video.videoId)
    }
  } finally { submitting.value = false; submitProgress.value = '' }
}
async function submitPrompt() {
  const prompt = form.prompt.trim()
  if (!prompt) { submitError.value = '请填写创作提示词。'; return }
  submitting.value = true; submitError.value = ''
  try {
    const created = await api.value.createVideoFromPrompt({
      title: form.title.trim() || undefined,
      summary: form.summary.trim() || undefined,
      prompt,
      model: selectedModel.value || undefined
    })
    router.replace('/works/videos/' + created.video.videoId)
  } catch (failure) {
    submitError.value = friendlyErrorMessage({ status: failure.status, code: failure.code, message: failure.message, fallback: '视频生成失败，请稍后重试。' })
    await handleError(failure)
  } finally { submitting.value = false }
}
async function submitUpload() {
  if (!uploadFile.value) { submitError.value = '请选择要上传的视频文件。'; return }
  if (!workId.value) { submitError.value = '请先选择要归入的剧本。'; return }
  submitting.value = true; submitError.value = ''
  try {
    const created = await api.value.uploadVideo({
      file: uploadFile.value,
      workId: workId.value,
      chapterId: selectedChapterId.value || undefined,
      title: form.title.trim() || undefined,
      summary: form.summary.trim() || undefined,
      durationSeconds: uploadDuration.value || undefined
    })
    router.replace('/works/videos/' + created.video.videoId)
  } catch (failure) {
    const fallback = failure.status === 413 ? '视频文件过大，单个文件不能超过 500MB。' : '视频上传失败，请稍后重试。'
    submitError.value = friendlyErrorMessage({ status: failure.status, code: failure.code, message: failure.message, fallback })
    await handleError(failure)
  } finally { submitting.value = false }
}
async function resumeFromQuery() {
  const queryWorkId = Number(route.query.workId)
  if (!Number.isSafeInteger(queryWorkId) || queryWorkId <= 0) return
  workId.value = queryWorkId
  selectedWork.value = works.value.find(work => work.workId === queryWorkId) || null
  if (mode.value === 'ai') createMode.value = 'storyboard'
  step.value = 2
  if (!selectedWork.value) {
    try { selectedWork.value = (await api.value.getWork(queryWorkId, { includeChapterContent: false }))?.work || null } catch { /* 无权限时由分镜加载给出提示 */ }
  }
  await (mode.value === 'ai' ? loadStoryboards() : loadChapters())
  if (mode.value !== 'ai') return
  // 从章节分镜页「视频制作」跳入：预选分镜与镜头，直达确认生成。
  const qStoryboardId = Number(route.query.storyboardId)
  const qChapterId = Number(route.query.chapterId)
  const board = storyboards.value.find(row => String(row.storyboardId) === String(qStoryboardId || ''))
    || (qChapterId ? storyboards.value.find(row => String(row.chapterId) === String(qChapterId)) : null)
  if (!board) return
  selectStoryboard(board)
  const qShotNo = Number(route.query.shotNo)
  const shotCount = parseStoryboardShotTexts(board.content || '').length
  if (Number.isSafeInteger(qShotNo) && qShotNo >= 1 && qShotNo <= shotCount) {
    selectedShots.value = [qShotNo]
    if (!form.title.trim()) form.title = `${board.chapterTitle || '分镜视频'}·镜头${qShotNo}`
    step.value = 4 // 带镜头预选时直达确认生成
  } else {
    step.value = 3 // 只预选了分镜时先到选择镜头页
  }
}
onMounted(async () => {
  await Promise.allSettled([loadStyleTemplates(), load(), loadModels()])
  await resumeFromQuery()
})
</script>

<style scoped>
.prompt-studio { max-width: 980px; margin: 0 auto; padding: 20px 0 40px; }
.prompt-intro { margin-bottom: 18px; text-align: center; }
.prompt-eyebrow { color: var(--indigo-dim); font-size: 11px; font-weight: 700; letter-spacing: .16em; }
.prompt-eyebrow span { margin: 0 5px; color: var(--rule-2); }
.prompt-intro h1 { margin: 6px 0 4px; color: var(--ink); font-size: clamp(25px, 3vw, 34px); line-height: 1.3; letter-spacing: -.02em; }
.prompt-intro h1 span { color: var(--indigo); }
.prompt-intro p { margin: 0; color: var(--ink-3); font-size: 14px; }
.prompt-composer { padding: 20px; border: 1px solid var(--rule); border-radius: var(--card-radius); background: var(--paper); box-shadow: 0 12px 36px rgba(36, 78, 107, .07); }
.composer-heading, .composer-heading > div, .composer-controls, .composer-hint { display: flex; align-items: center; }
.composer-heading { justify-content: space-between; gap: 12px; }
.composer-heading > div { gap: 10px; color: var(--ink); font-size: 15px; }
.composer-icon { display: grid; width: 32px; height: 32px; place-items: center; border-radius: 10px; background: var(--indigo-wash); color: var(--indigo); }
.composer-type { padding: 6px 10px; border-radius: 20px; background: var(--indigo-wash); color: var(--indigo); font-size: 12px; }
.prompt-input textarea { display: block; box-sizing: border-box; width: 100%; min-height: 110px; margin-top: 12px; padding: 14px; resize: vertical; border: 1px solid var(--rule); border-radius: var(--radius); outline: none; background: var(--ochre-w); color: var(--ink); font: inherit; font-size: 15px; line-height: 1.7; }
.prompt-input textarea:focus { border-color: var(--indigo-dim); box-shadow: 0 0 0 3px var(--indigo-wash); }
.prompt-input textarea::placeholder { color: var(--ink-3); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; }
.composer-hint { justify-content: space-between; gap: 12px; margin-top: 6px; color: var(--ink-3); font-size: 12px; }
.composer-controls { justify-content: space-between; gap: 14px; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--rule); }
.model-control { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; color: var(--ink-3); font-size: 12px; }
.model-control select, .model-fallback { max-width: 280px; padding: 10px 30px 10px 12px; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--paper); color: var(--ink-2); font: inherit; font-weight: 600; }
.generate-button { min-width: 142px; padding: 12px 16px; border: 0; border-radius: var(--radius); background: var(--indigo); color: white; font: inherit; font-weight: 700; cursor: pointer; }
.generate-button span { margin-left: 12px; }
.generate-button:hover:not(:disabled) { opacity: .88; }
.generate-button:disabled { opacity: .45; cursor: not-allowed; }
.model-info { display: flex; flex-wrap: wrap; gap: 8px 18px; margin-top: 8px; color: var(--ink-3); font-size: 12px; line-height: 1.6; }
.prompt-permission { color: var(--cinnabar); font-size: 12px; }
.prompt-bottom { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 12px; align-items: start; }
.video-details, .prompt-guide { border: 1px solid var(--rule); border-radius: var(--card-radius); background: var(--paper); }
.video-details summary { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 18px; cursor: pointer; list-style: none; }
.video-details summary::-webkit-details-marker { display: none; }
.video-details summary > span:first-child { display: grid; gap: 5px; }
.video-details b, .prompt-guide b { color: var(--ink); font-size: 14px; }
.video-details small, .prompt-guide p { color: var(--ink-3); font-size: 12px; line-height: 1.7; }
.details-toggle { color: var(--indigo); font-size: 20px; }
.video-details[open] .details-toggle { transform: rotate(45deg); }
.details-fields { display: grid; gap: 14px; padding: 0 18px 18px; }
.details-fields label { display: grid; gap: 7px; color: var(--ink-2); font-size: 12px; }
.details-fields input, .details-fields textarea { box-sizing: border-box; width: 100%; padding: 10px 12px; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--paper); font: inherit; color: var(--ink); }
.details-fields textarea { resize: vertical; }
.prompt-guide { display: flex; gap: 12px; padding: 14px 18px; }
.guide-icon { color: var(--indigo); font-size: 21px; line-height: 1; }
.prompt-guide p { margin: 5px 0 0; }
@media (max-width: 640px) {
  .prompt-studio { padding: 20px 0 40px; }
  .prompt-composer { padding: 18px; }
  .composer-controls { align-items: stretch; flex-direction: column; }
  .model-control select { flex: 1; min-width: 0; }
  .prompt-bottom { grid-template-columns: 1fr; }
}
.create-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.video-steps { display: grid; grid-template-columns: repeat(var(--step-count, 3), minmax(0, 1fr)); margin: 18px 0 0; padding: 0; list-style: none; border: 1px solid var(--rule); border-radius: var(--radius); overflow: hidden; }
.video-steps li { display: flex; align-items: center; gap: 10px; padding: 14px 18px; border-right: 1px solid var(--rule); background: var(--paper-2); }
.video-steps li:last-child { border-right: 0; }
.video-steps li[data-state="active"] { background: #fff; }
.video-steps li[data-state="active"] .step-no { background: var(--cinnabar); color: #fff; border-color: var(--cinnabar); }
.video-steps li[data-state="done"] .step-no { background: var(--bamboo-w); color: var(--bamboo); border-color: transparent; }
.step-no { display: grid; place-items: center; width: 26px; height: 26px; flex: none; border: 1px solid var(--rule); border-radius: 50%; font-size: 12px; color: var(--ink-3); }
.step-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.step-copy b { font-size: 14px; }
.step-copy small { font-size: 12px; color: var(--ink-3); }
.create-step { display: flex; flex-direction: column; gap: 16px; padding-top: 26px; }
.mode-picks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; max-width: 880px; }
.mode-pick { display: flex; flex-direction: column; gap: 8px; padding: 20px; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--paper-2); text-align: left; }
.mode-pick:hover { border-color: #9ab1c1; box-shadow: 0 6px 16px rgb(31 58 81 / 8%); }
.mode-pick:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.mode-pick b { font-family: var(--serif); font-size: 18px; }
.mode-pick small { color: var(--ink-2); font-size: 13px; line-height: 1.6; }
.mode-tag { align-self: flex-start; padding: 1px 8px; border-radius: 999px; background: var(--bamboo-w); color: var(--bamboo); font-size: 11.5px; }
.step-head h1 { margin: 0; font-family: var(--serif); font-size: 26px; font-weight: 600; letter-spacing: .04em; }
.step-head p { margin: 6px 0 0; color: var(--ink-2); font-size: 13px; }
.step-tools { display: flex; align-items: center; gap: 14px; }
.step-search { width: min(340px, 100%); height: 34px; padding: 0 10px; }
.step-tools .cost { margin-left: auto; }
.upload-drop { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 30px 18px; border: 1px dashed var(--rule); border-radius: 10px; background: var(--paper-2); text-align: center; cursor: pointer; }
.upload-drop:hover { border-color: var(--indigo); background: var(--indigo-wash); }
.upload-drop[data-filled="true"] { border-style: solid; border-color: var(--bamboo); background: var(--bamboo-w); }
.upload-drop input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
.upload-drop b { font-size: 14px; word-break: break-all; }
.upload-drop small { font-size: 12px; color: var(--ink-3); }
.step-linked { margin: 0; color: var(--ink-3); font-size: 12px; }
.pick-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.pick-card { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 12px; padding: 10px; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--paper-2); text-align: left; }
.pick-card:hover { border-color: #9ab1c1; box-shadow: 0 6px 16px rgb(31 58 81 / 8%); }
.pick-card:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.pick-cover { display: grid; place-items: center; aspect-ratio: 3 / 4; border-radius: 6px; background: linear-gradient(160deg, #24313d, #101820); color: rgb(255 255 255 / .5); font-family: var(--serif); font-size: 32px; }
.pick-copy { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.pick-title { font-family: var(--serif); font-size: 16px; }
.pick-meta { font-size: 12px; color: var(--ink-3); }
.pick-summary { display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; font-size: 13px; line-height: 1.5; color: var(--ink-2); }
.storyboard-picks { display: flex; flex-direction: column; gap: 10px; }
.storyboard-pick { display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border: 1px solid var(--rule); border-radius: 10px; background: var(--paper-2); text-align: left; }
.storyboard-pick:hover { border-color: #9ab1c1; }
.storyboard-pick:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.storyboard-pick[data-selected="true"] { border-color: var(--indigo); background: var(--indigo-wash); box-shadow: inset 3px 0 0 var(--indigo); }
.pick-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.pick-head b { font-family: var(--serif); font-size: 15px; }
.pick-tags { flex: none; font-size: 12px; color: var(--ink-3); }
.pick-body { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-size: 13px; line-height: 1.6; color: var(--ink-2); }
.step-foot { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding-top: 6px; }
.step-actions { display: flex; gap: 10px; flex: none; }
.confirm-sheet { display: flex; flex-direction: column; gap: 16px; width: 100%; max-width: 720px; margin-inline: auto; padding: 20px; border: 1px solid var(--rule); border-radius: var(--radius); background: #fff; }
.confirm-tabs { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
.confirm-tab { border: 1px solid var(--rule); background: var(--paper); color: var(--ink-2); border-radius: 999px; padding: 6px 14px; font-size: 12.5px; font-weight: 600; cursor: pointer; }
.confirm-tab.active { border-color: var(--indigo); background: var(--indigo); color: #fff; }
.confirm-tab:disabled { opacity: .5; cursor: not-allowed; }
.confirm-row { display: grid; gap: 6px; }
.confirm-key { font-size: 12.5px; color: var(--ink-2); }
.confirm-key em { color: var(--cinnabar); font-style: normal; }
.confirm-row input:not([type='checkbox']):not([type='radio']), .confirm-row select, .confirm-row textarea { width: 100%; padding: 8px 10px; border: 1px solid var(--rule); border-radius: 6px; background: #fff; font: inherit; font-size: 14px; }
.confirm-row select { height: 36px; padding-block: 0; }
.confirm-row input:not([type='checkbox']):not([type='radio']):focus-visible, .confirm-row select:focus-visible, .confirm-row textarea:focus-visible { outline: 2px solid var(--indigo-dim); outline-offset: 1px; }
.field-hint { font-size: 12px; color: var(--ink-3); }
.confirm-note { margin: 0; padding: 8px 10px; border: 1px dashed var(--rule); border-radius: 6px; color: var(--ink-3); font-size: 13px; }
.shot-pick-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 6px; }
.shot-pick-head .confirm-note { border: 0; padding: 0; }
.shot-pick-list { margin: 0; padding: 0; list-style: none; max-height: 232px; overflow: auto; border: 1px solid var(--rule); border-radius: 6px; background: #fff; }
.shot-pick-list li + li { border-top: 1px solid var(--rule); }
.shot-pick { display: flex; align-items: center; gap: 10px; padding: 8px 10px; cursor: pointer; }
.shot-pick:hover { background: rgb(23 30 38 / 3%); }
.shot-pick b { flex: none; font-size: 13px; white-space: nowrap; }
.shot-pick-text { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink-3); font-size: 13px; }
.model-picks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.model-pick { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: 1px solid var(--rule); border-radius: 10px; background: var(--paper-2); text-align: left; }
.model-pick:hover { border-color: #9ab1c1; }
.model-pick:focus-visible { outline: 2px solid var(--indigo); outline-offset: 2px; }
.model-pick[data-selected="true"] { border-color: var(--indigo); background: var(--indigo-wash); box-shadow: inset 3px 0 0 var(--indigo); }
.model-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.model-head b { font-family: var(--serif); font-size: 15px; }
.model-chip { flex: none; padding: 1px 6px; border-radius: 999px; background: var(--bamboo-w); color: var(--bamboo); font-size: 11px; }
.model-key { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; color: var(--ink-3); }
.model-meta { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: var(--ink-2); }
@media (max-width: 720px) {
  .model-picks { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 1180px) {
  .pick-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .video-steps { grid-template-columns: minmax(0, 1fr); }
  .video-steps li { border-right: 0; border-bottom: 1px solid var(--rule); }
  .video-steps li:last-child { border-bottom: 0; }
  .pick-grid { grid-template-columns: minmax(0, 1fr); }
  .mode-picks { grid-template-columns: minmax(0, 1fr); }
  .step-foot { flex-direction: column; align-items: flex-start; }
}

/* 风格模板：下拉选项（提示词创作页与确认页共用） */
.style-select-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.style-select-row select { max-width: 340px; padding: 8px 30px 8px 10px; border: 1px solid var(--rule); border-radius: var(--radius); background: var(--paper); color: var(--ink-2); font: inherit; font-size: 13.5px; }
.style-select-row select:focus-visible { outline: 2px solid var(--indigo-dim); outline-offset: 1px; }
.style-picks-label { color: var(--ink-2); font-size: 12.5px; }
.confirm-cast .cast-pick { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.cast-picks { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px; }
.cast-pick-row { display: flex; align-items: center; gap: 8px; padding: 7px 10px; border: 1px solid var(--rule); border-radius: 8px; background: #fff; font-size: 13px; cursor: pointer; }
.cast-pick-row:hover { border-color: var(--rule-2); }
.cast-pick-row[data-checked="true"] { border-color: var(--indigo); background: var(--indigo-wash); }
.cast-pick-row input { flex: none; }
.cast-avatar { display: grid; place-items: center; width: 36px; height: 36px; flex: none; overflow: hidden; border-radius: 50%; background: #e9eef1; color: var(--ink-2); font-family: var(--serif); font-size: 14px; }
.cast-avatar img { display: block; width: 100%; height: 100%; object-fit: contain; }
.cast-copy { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.cast-name { color: var(--ink); }
.cast-copy small { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--ink-3); font-size: 11.5px; }
.cast-pick-all { align-self: flex-start; }
</style>
