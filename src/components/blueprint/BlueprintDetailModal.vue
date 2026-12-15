<template>
  <Teleport to="body">
    <div v-if="modelValue" class="modal-mask show" @click.self="close">
      <div class="modal blueprint-modal" role="dialog" aria-modal="true" :aria-label="heading.title">
        <header class="modal-head">
          <div class="head-left">
            <button v-if="canBack" class="btn sm ghost modal-back" type="button" @click="goBack">{{ backLabel }}</button>
            <div>
              <h2>{{ heading.title }}</h2>
              <p>{{ heading.sub }}</p>
            </div>
          </div>
          <button class="close" type="button" aria-label="关闭" @click="close">×</button>
        </header>
        <div class="modal-body">
          <div v-if="allowGen && imageStyles.length && ['characters', 'character', 'items', 'item'].includes(kind)" class="style-bar">
            <span class="style-bar-label">画风提示词组</span>
            <select v-model.number="imageStyleId" class="style-select">
              <option :value="0">默认（系统提示词）</option>
              <option v-for="s in imageStyles" :key="s.styleId" :value="s.styleId">{{ s.styleName }}</option>
            </select>
            <span class="style-bar-hint">三视图按所选画风的提示词组生成；未配置的环节自动回落默认提示词。AI 生图每张消耗 50 积分（三视图共 150），图库素材免费；证件照从正面图自动裁剪，不另耗积分。</span>
          </div>
          <template v-if="kind === 'characters' || kind === 'character'">
            <article v-for="character in shownCharacters" :key="character.key" class="char-detail">
              <div class="char-media">
                <ThreeViewGlyph :name="character.name" :color="character.color" :urls="character.threeViewUrls" />
                <div class="tv-cap">人物三视图</div>
                <div v-if="allowGen" class="gen-bar">
                  <button class="btn sm" type="button" :disabled="genBusy(genLockId('character', character.key))" @click="openPromptBox('character', character)">
                    {{ genBusy(genLockId('character', character.key)) ? '生成中 ' + viewProgressLabel(character.key) : (hasViews(character) ? '重新生成三视图' : 'AI 生成三视图') }}
                  </button>
                  <span v-if="hasViews(character)" class="redo-views">
                    只重出
                    <button v-for="view in CHARACTER_VIEWS" :key="view.key" class="btn sm ghost" type="button"
                            :disabled="genBusy(genLockId('character', character.key))"
                            @click="openPromptBox('character', character, [view.key])">{{ view.label }}</button>
                  </span>
                  <button class="btn sm ghost" type="button" :disabled="genBusy(genLockId('character', character.key))" @click="openGallery(character)">从图库选择</button>
                  <span v-if="gen['c:' + character.key + ':error']" class="gen-error">{{ gen['c:' + character.key + ':error'] }}</span>
                  <span v-if="gen['c:' + character.key + ':id:error']" class="gen-error">{{ gen['c:' + character.key + ':id:error'] }}</span>
                </div>
                <div v-if="hasViews(character) || character.portraitUrl" class="gen-bar">
                  <button v-if="hasViews(character)" class="btn sm ghost" type="button" @click="exportViews(character)">导出三视图</button>
                  <button v-if="character.portraitUrl" class="btn sm ghost" type="button" @click="exportIdPhoto(character)">导出证件照</button>
                </div>
                <div v-if="character.portraitUrl" class="id-photo">
                  <el-image
                    class="item-image id-image"
                    :src="resolveImage(character.portraitUrl)"
                    :alt="character.name + '证件照'"
                    :preview-src-list="[resolveImage(character.portraitUrl)]"
                    :z-index="2400"
                    preview-teleported
                    hide-on-click-modal
                  />
                  <div class="tv-cap">证件照</div>
                </div>
                <p v-if="allowGen" class="gen-hint">三视图完成后会自动从正面图裁剪证件照；某个视角构图不满意，点「只重出」对应视角即可（一张 50 积分，不必三张重画）。</p>
              </div>
              <div class="char-body">
                <h4>{{ character.name }}</h4>
                <div class="ctag">{{ character.role || '身份待补充' }}</div>
                <dl class="dl">
                  <dt>年龄 / 性别</dt><dd>{{ [character.age, character.gender].filter(Boolean).join(' / ') || '待补充' }}</dd>
                  <dt>外貌与气质</dt><dd>{{ character.appearance || '待补充' }}</dd>
                  <dt>人物目标</dt><dd>{{ character.goal || '待补充' }}</dd>
                  <dt>性格特点</dt><dd>{{ character.trait || '待补充' }}</dd>
                  <dt>人物秘密</dt><dd>{{ character.secret || '待补充' }}</dd>
                  <dt>成长线</dt><dd>{{ character.growth || '待补充' }}</dd>
                </dl>
                <button v-if="showRegen && kind === 'characters'" class="btn sm ghost" type="button" :disabled="busy" @click="emit('focus', { kind: 'character', key: character.key })">单独整理</button>
              </div>
            </article>
            <p v-if="!shownCharacters.length" class="blue-empty">作品资料里还没有人物，可让 AI 重新整理主要人物。</p>
          </template>

          <template v-else-if="kind === 'items' || kind === 'item'">
            <article v-for="item in shownItems" :key="item.key" class="char-detail item-detail">
              <div class="item-art">
                <ThreeViewGlyph kind="item" :name="item.name" :icon="item.icon" :urls="itemViewUrls(item)" />
                <div v-if="allowGen" class="gen-bar">
                  <button class="btn sm" type="button" :disabled="genBusy(genLockId('item', item.key))" @click="openPromptBox('item', item)">
                    {{ genBusy(genLockId('item', item.key)) ? '生成中 ' + viewProgressLabel(item.key, ITEM_VIEWS, 'item:') : (hasItemViews(item) ? '重新生成三视图' : 'AI 生成三视图') }}
                  </button>
                  <span v-if="hasItemViews(item)" class="redo-views">
                    只重出
                    <button v-for="view in ITEM_VIEWS" :key="view.key" class="btn sm ghost" type="button"
                            :disabled="genBusy(genLockId('item', item.key))"
                            @click="openPromptBox('item', item, [view.key])">{{ view.label }}</button>
                  </span>
                  <span v-if="gen['i:' + item.key + ':error']" class="gen-error">{{ gen['i:' + item.key + ':error'] }}</span>
                </div>
                <div v-if="hasItemViews(item)" class="gen-bar">
                  <button class="btn sm ghost" type="button" @click="exportItem(item)">导出三视图</button>
                </div>
              </div>
              <div>
                <h4>{{ item.name }}</h4>
                <div class="ctag">关键物品 · {{ item.state || '状态待补充' }}</div>
                <p class="item-desc">{{ item.desc || '暂无物品描述。' }}</p>
                <dl class="dl compact">
                  <dt>件数</dt><dd>{{ item.count || '待定' }}</dd>
                  <dt>持有人</dt><dd>{{ item.owner || '待定' }}</dd>
                </dl>
                <button v-if="showRegen && kind === 'items'" class="btn sm ghost" type="button" :disabled="busy" @click="emit('focus', { kind: 'item', key: item.key })">单独整理</button>
                <div class="track">
                  <span v-for="(point, index) in item.track" :key="index">第 {{ point.chapterNo || '?' }} 章 {{ point.event }}</span>
                  <span v-if="!item.track.length" class="track-empty">尚未记录追踪轨迹</span>
                </div>
              </div>
            </article>
            <p v-if="!shownItems.length" class="blue-empty">作品资料里还没有物品，可让 AI 重新整理关键物品。</p>
          </template>

          <template v-else-if="kind === 'world'">
            <div class="prose">
              <h4>世界观</h4>
              <p>{{ blueprint.world.setting || '暂无世界观设定。' }}</p>
              <h4>规则</h4>
              <dl v-if="blueprint.world.rules.length" class="dl">
                <template v-for="rule in blueprint.world.rules" :key="rule.name">
                  <dt>{{ rule.name || '规则' }}</dt><dd>{{ rule.detail }}</dd>
                </template>
              </dl>
              <p v-else class="blue-empty">暂无规则条目。</p>
              <template v-if="blueprint.world.constraints.length">
                <h4>创作限制</h4>
                <ul class="bullet-list"><li v-for="(rule, index) in blueprint.world.constraints" :key="index">{{ rule }}</li></ul>
              </template>
            </div>
          </template>

          <template v-else-if="kind === 'outline'">
            <div class="prose">
              <h4>故事主线</h4>
              <p>{{ blueprint.outline.mainline || '暂无故事主线。' }}</p>
              <h4>三幕结构</h4>
              <dl v-if="blueprint.outline.acts.length" class="dl">
                <template v-for="act in blueprint.outline.acts" :key="act.name">
                  <dt>{{ act.name }}{{ act.range ? ' · ' + act.range : '' }}</dt>
                  <dd>{{ act.summary }}<ul v-if="act.beats?.length"><li v-for="(beat, index) in act.beats" :key="index">{{ beat }}</li></ul></dd>
                </template>
              </dl>
              <p v-else class="blue-empty">三幕结构尚未整理，可让 AI 重新整理作品大纲。</p>
              <h4>结尾悬念</h4>
              <p>{{ blueprint.outline.endingHanger || '暂无结尾悬念。' }}</p>
            </div>
          </template>

          <template v-else>
            <div class="prose">
              <h4>一句话梗概</h4>
              <p>{{ blueprint.storyCore.logline || '暂无一句话梗概。' }}</p>
              <h4>故事简介</h4>
              <p>{{ blueprint.storyCore.summary || '暂无故事简介。' }}</p>
              <dl class="dl">
                <dt>核心冲突</dt><dd>{{ blueprint.storyCore.coreConflict || '待补充' }}</dd>
                <dt>叙事风格</dt><dd>{{ blueprint.storyCore.narrativeStyle || '待补充' }}</dd>
                <dt>内容边界</dt><dd>{{ blueprint.storyCore.contentBoundary || '待补充' }}</dd>
                <dt>结局基调</dt><dd>{{ blueprint.storyCore.endingTone || '待补充' }}</dd>
              </dl>
            </div>
          </template>
        </div>
        <footer class="modal-foot">
          <template v-if="showRegen">
            <input
              v-model="instruction"
              class="regen-input"
              type="text"
              maxlength="200"
              placeholder="告诉 AI 需要怎么调整，例如：冲突再提前一点…"
              :disabled="busy"
              @keyup.enter="regenerate"
            />
            <button class="btn light" type="button" :disabled="busy" @click="regenerate">{{ busy ? '正在重新整理…' : '让 AI 重新整理' }}</button>
          </template>
          <button v-else class="btn quiet" type="button" @click="close">关闭</button>
          <button class="btn" type="button" @click="close">完成</button>
        </footer>
      </div>
    </div>

    <!-- 图库免费素材选择：一组三张（正/侧/背），选中即整组应用，并自动从正面图裁剪证件照，不花积分 -->
    <div v-if="gallery.open" class="modal-mask show" @click.self="closeGallery">
      <div class="modal blueprint-modal gallery-modal" role="dialog" aria-modal="true" aria-label="图库素材">
        <header class="modal-head">
          <div>
            <h2>从图库选择三视图素材</h2>
            <p>用于「{{ gallery.character?.name || '人物' }}」· 素材按组提供（正面/侧面/背面三张），整组应用并自动裁剪证件照</p>
          </div>
          <button class="close" type="button" aria-label="关闭" @click="closeGallery">×</button>
        </header>
        <div ref="galleryBody" class="modal-body">
          <div class="gallery-filter">
            <select v-model="gallery.style" @change="loadGallery(1)">
              <option value="">全部风格</option>
              <option value="2d">二维</option>
              <option value="3d_anime">三维动漫</option>
              <option value="photorealistic">写实</option>
              <option value="semi_realistic">半写实</option>
            </select>
            <input v-model="gallery.keyword" type="text" maxlength="50" placeholder="按素材名称搜索…" @keyup.enter="loadGallery(1)" />
            <button class="btn sm" type="button" :disabled="gallery.loading" @click="loadGallery(1)">搜索</button>
          </div>
          <p v-if="gallery.loading" class="blue-empty">素材加载中…</p>
          <p v-else-if="gallery.error" class="gen-error">{{ gallery.error }}</p>
          <p v-else-if="!gallery.rows.length" class="blue-empty">图库暂无可用的人物三视图素材，可换个风格或关键词，或改用 AI 生成。</p>
          <template v-else>
            <div class="gallery-grid">
              <button v-for="row in gallery.rows" :key="row.id" type="button" class="gallery-item" :class="{ picked: gallery.picked?.id === row.id }" @click="gallery.picked = row">
                <span class="gallery-trio">
                  <img v-for="view in CHARACTER_VIEWS" :key="view.key" :src="resolveImage(row.views?.[view.key] || '')" :alt="row.name + view.label" loading="lazy" />
                </span>
                <span class="gallery-name">{{ row.name }} · {{ CHARACTER_VIEWS.map(view => view.label).join('/') }}</span>
              </button>
            </div>
            <!-- 每页固定 3 行 × 4 组：一屏看完一页，翻页比滚动快 -->
            <div v-if="gallery.total > GALLERY_PAGE_SIZE" class="gallery-pager">
              <button class="btn sm quiet" type="button" :disabled="gallery.page <= 1" @click="loadGallery(gallery.page - 1)">上一页</button>
              <span class="gallery-page-info">第 {{ gallery.page }} / {{ galleryPages }} 页 · 共 {{ gallery.total }} 组</span>
              <button class="btn sm quiet" type="button" :disabled="gallery.page >= galleryPages" @click="loadGallery(gallery.page + 1)">下一页</button>
            </div>
          </template>
        </div>
        <footer class="modal-foot">
          <button class="btn quiet" type="button" :disabled="gallery.applying" @click="closeGallery">取消</button>
          <button class="btn light" type="button" :disabled="!gallery.picked || gallery.applying" @click="applyGallery">
            {{ gallery.applying ? '应用中…' : '用它作为三视图' }}
          </button>
        </footer>
      </div>
    </div>
    <!-- 生图前先写提示词：点「开始生图」才真正计费出图；切换生图类型不清空已输入内容 -->
    <div v-if="promptBox.open" class="modal-mask show" @click.self="closePromptBox">
      <div class="modal blueprint-modal prompt-modal" role="dialog" aria-modal="true" aria-label="AI 生图要求">
        <header class="modal-head">
          <div>
            <h2>AI 生图要求</h2>
            <p>用于「{{ promptBox.name }}」· 写在下面的内容会作为「补充要求」拼在画风与档案信息之后</p>
          </div>
          <button class="close" type="button" aria-label="关闭" @click="closePromptBox">×</button>
        </header>
        <div class="modal-body">
          <div class="prompt-types">
            <span class="style-bar-label">生图类型</span>
            <button class="btn sm" :class="{ light: !promptBox.only.length }" type="button" @click="setPromptType([])">
              整套三视图（{{ promptBox.views.length }} 张）
            </button>
            <button v-for="view in promptBox.views" :key="view.key" class="btn sm"
                    :class="{ light: promptBox.only.includes(view.key) }" type="button"
                    @click="setPromptType([view.key])">只出{{ view.label }}</button>
          </div>
          <textarea
            v-model="promptBox.text"
            class="prompt-input"
            rows="6"
            maxlength="500"
            placeholder="写下这一次要的样子：服装与配色、发型、材质、气质、必须出现或必须避开的细节…留空则按档案信息直接生成"
          ></textarea>
          <p class="gen-hint">预计消耗：{{ promptCostHint }}。画风与档案信息已自动带入，这里只写本次的额外要求；证件照由正面图裁剪，不另耗积分。</p>
        </div>
        <footer class="modal-foot">
          <button class="btn quiet" type="button" :disabled="promptBusy" @click="closePromptBox">取消</button>
          <button class="btn light" type="button" :disabled="promptBusy" @click="startPromptedGen">
            {{ promptBusy ? '正在生成…' : '开始生图' }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import ThreeViewGlyph from './ThreeViewGlyph.vue'
import { CHARACTER_VIEWS, ITEM_VIEWS, itemViewUrls, genLockId, isAssetGenBusy, generateCharacterViews as runThreeViews, generateIdPhoto as runIdPhoto, generateItemViews as runItemViews } from '../../utils/assetImage.js'
import { listGalleryAssets } from '../../api/creator.js'
import { loadImageStyles } from '../../utils/imageStyles.js'
import { mediaUrl } from '../../utils/avatarUrl.js'

// 资料详情弹窗：Blueprint 四张卡与工作台「查看完整资料」共用同一套版式。
const props = defineProps({
  modelValue: Boolean,
  kind: { type: String, default: 'story' },
  blueprint: { type: Object, required: true },
  focusKey: { type: String, default: '' },
  showRegen: { type: Boolean, default: true },
  // 生图按钮独立开关：没有 AI 起稿会话的作品也应能生成图片
  allowGen: { type: Boolean, default: true },
  busy: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'regenerate', 'focus', 'images'])
const instruction = ref('')
const resolveImage = url => mediaUrl(url)

/* ───────── AI 生图 ───────── */
const gen = reactive({})
const viewState = reactive({})
const artStyle = computed(() => props.blueprint.storyCore.narrativeStyle || '')
const imageStyles = ref([])
const imageStyleId = ref(0)
let stylesLoaded = false
async function ensureImageStyles() {
  if (stylesLoaded) return
  stylesLoaded = true
  imageStyles.value = await loadImageStyles()
}
/* 生图前填写的提示词：输入框全场只有一份，切换生图类型（整套 / 只出某视角）不清空内容，
   关闭详情弹窗时才重置。声明必须早于下面的 modelValue 监听（immediate 会同步执行）。 */
const promptBox = reactive({ open: false, kind: 'character', key: '', name: '', views: CHARACTER_VIEWS, only: [], text: '' })
watch(() => props.modelValue, open => {
  if (open) ensureImageStyles()
  else promptBox.text = ''
}, { immediate: true })

const hasViews = character => CHARACTER_VIEWS.some(view => character.threeViewUrls?.[view.key])
const hasItemViews = item => ITEM_VIEWS.some(view => itemViewUrls(item)[view.key])
// 互斥状态在 assetImage 模块里，工作台物品区和弹窗共用一份，避免两处同时点出双份计费。
const busyTick = ref(0)
const genBusy = id => (busyTick.value, isAssetGenBusy(id))
const bumpBusy = () => { busyTick.value += 1 }
onMounted(() => window.addEventListener('asset-image-busy', bumpBusy))
onBeforeUnmount(() => window.removeEventListener('asset-image-busy', bumpBusy))
function viewProgressLabel(key, views = CHARACTER_VIEWS, prefix = '') {
  const done = views.filter(view => viewState[`${prefix}${key}:${view.key}`] === 'done').length
  return `${done}/${views.length}`
}
async function genCharacterViews(character, { only = null, notes = '' } = {}) {
  const slot = 'c:' + character.key
  if (gen[slot]) return
  gen[slot] = true
  delete gen[`${slot}:error`]
  for (const view of CHARACTER_VIEWS) viewState[`${character.key}:${view.key}`] = ''
  try {
    const urls = await runThreeViews(character, {
      style: artStyle.value,
      styleId: imageStyleId.value,
      only,
      notes,
      onProgress: (viewKey, state) => { viewState[`${character.key}:${viewKey}`] = state }
    })
    emit('images', { kind: 'character', key: character.key, patch: { threeViewUrls: { ...character.threeViewUrls, ...urls } } })
    // 证件照由正面图裁剪：本次没重画正面，就不必再裁一张、再写一次资料。
    if (!only || only.includes('front')) {
      await genIdPhoto({ ...character, threeViewUrls: { ...character.threeViewUrls, ...urls } })
    }
  } catch (error) {
    gen[`${slot}:error`] = error?.message || '生图失败，请稍后重试'
  } finally {
    gen[slot] = false
  }
}
async function genIdPhoto(character) {
  const slot = 'c:' + character.key + ':id'
  if (gen[slot]) return
  gen[slot] = true
  delete gen[`${slot}:error`]
  try {
    const portraitUrl = await runIdPhoto(character)
    emit('images', { kind: 'character', key: character.key, patch: { portraitUrl } })
  } catch (error) {
    gen[`${slot}:error`] = error?.message || '证件照生成失败，请稍后重试'
  } finally {
    gen[slot] = false
  }
}
async function genItem(item, { only = null, notes = '' } = {}) {
  const slot = 'i:' + item.key
  if (gen[slot]) return
  gen[slot] = true
  delete gen[`${slot}:error`]
  for (const view of ITEM_VIEWS) viewState[`item:${item.key}:${view.key}`] = ''
  try {
    const urls = await runItemViews(item, {
      style: artStyle.value,
      styleId: imageStyleId.value,
      only,
      notes,
      onProgress: (viewKey, state) => { viewState[`item:${item.key}:${viewKey}`] = state }
    })
    emit('images', { kind: 'item', key: item.key, patch: { threeViewUrls: { ...item.threeViewUrls, ...urls }, imageUrl: urls.front } })
  } catch (error) {
    gen[`${slot}:error`] = error?.message || '生图失败，请稍后重试'
  } finally {
    gen[slot] = false
  }
}

const promptTarget = computed(() => (promptBox.kind === 'character' ? props.blueprint.characters : props.blueprint.items)
  .find(entry => entry.key === promptBox.key))
const promptBusy = computed(() => genBusy(genLockId(promptBox.kind, promptBox.key)))
const promptCostHint = computed(() => {
  const count = promptBox.only.length || promptBox.views.length
  return `${count} 张 × 50 = ${count * 50} 积分`
})
function openPromptBox(kind, target, only = []) {
  promptBox.kind = kind
  promptBox.key = target.key
  promptBox.name = target.name
  promptBox.views = kind === 'character' ? CHARACTER_VIEWS : ITEM_VIEWS
  promptBox.only = [...only]
  promptBox.open = true
}
function setPromptType(only) {
  promptBox.only = [...only]
}
function closePromptBox() {
  promptBox.open = false
}
function startPromptedGen() {
  const target = promptTarget.value
  const kind = promptBox.kind
  const notes = promptBox.text.trim()
  const only = promptBox.only.length ? [...promptBox.only] : null
  promptBox.open = false
  if (!target) return
  if (kind === 'character') genCharacterViews(target, { only, notes })
  else genItem(target, { only, notes })
}

/* ───────── 图库免费素材 ───────── */
// 一页三行、每行四组：图库组数多时不再靠长滚动挑，翻页请求也更省流量。
const GALLERY_PAGE_SIZE = 12
const gallery = reactive({ open: false, loading: false, applying: false, rows: [], total: 0, page: 1, style: '', keyword: '', picked: null, character: null, error: '' })
const galleryBody = ref(null)
const galleryPages = computed(() => Math.max(1, Math.ceil(gallery.total / GALLERY_PAGE_SIZE)))

function openGallery(character) {
  gallery.open = true
  gallery.character = character
  gallery.picked = null
  gallery.error = ''
  if (!gallery.rows.length) loadGallery(1)
}
function closeGallery() {
  if (gallery.applying) return
  gallery.open = false
}
async function loadGallery(page = gallery.page) {
  gallery.loading = true
  gallery.picked = null
  gallery.error = ''
  try {
    const { list, total } = await listGalleryAssets({ style: gallery.style, keyword: gallery.keyword.trim(), page, pageSize: GALLERY_PAGE_SIZE })
    gallery.rows = list
    gallery.total = total
    gallery.page = page
    if (galleryBody.value) galleryBody.value.scrollTop = 0
  } catch (error) {
    gallery.error = error?.message || '图库素材加载失败，请稍后重试'
    gallery.rows = []
    gallery.total = 0
  } finally {
    gallery.loading = false
  }
}
async function applyGallery() {
  const character = gallery.character
  const asset = gallery.picked
  if (!character || !asset || gallery.applying) return
  const views = asset.views || {}
  const urls = CHARACTER_VIEWS.map(view => view.key).filter(key => views[key]).reduce((acc, key) => ({ ...acc, [key]: views[key] }), {})
  if (!urls.front) { ElMessage.error('该素材缺少正面图，无法作为三视图'); return }
  gallery.applying = true
  const slot = 'c:' + character.key
  gen[slot] = true
  try {
    emit('images', { kind: 'character', key: character.key, patch: { threeViewUrls: { ...character.threeViewUrls, ...urls } } })
    await genIdPhoto({ ...character, threeViewUrls: { ...character.threeViewUrls, ...urls } })
    gallery.open = false
    ElMessage.success('已整组应用图库素材，并生成三视图与证件照（未消耗积分）')
  } catch (error) {
    ElMessage.error(error?.message || '图库素材应用失败，请稍后重试')
  } finally {
    gen[slot] = false
    gallery.applying = false
  }
}

/* ───────── 导出 ───────── */
const fileSafe = text => String(text || '').replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 40) || 'image'
async function downloadMedia(url, fileName) {
  const resp = await fetch(mediaUrl(url))
  if (!resp.ok) throw new Error(`读取图片失败（HTTP ${resp.status}）`)
  const blob = await resp.blob()
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = fileName
  link.click()
  URL.revokeObjectURL(link.href)
}
async function exportViews(character) {
  try {
    await Promise.all(CHARACTER_VIEWS.map(view => {
      const url = character.threeViewUrls?.[view.key]
      return url ? downloadMedia(url, `${fileSafe(character.name)}-${view.label}.jpg`) : null
    }))
  } catch (error) {
    ElMessage.error(error?.message || '导出失败，请稍后重试')
  }
}
async function exportItem(item) {
  try {
    const urls = itemViewUrls(item)
    await Promise.all(ITEM_VIEWS.map(view => {
      const url = urls[view.key]
      return url ? downloadMedia(url, `${fileSafe(item.name)}-${view.label}.jpg`) : null
    }))
  } catch (error) {
    ElMessage.error(error?.message || '导出失败，请稍后重试')
  }
}
async function exportIdPhoto(character) {
  try {
    if (character.portraitUrl) await downloadMedia(character.portraitUrl, `${fileSafe(character.name)}-证件照.jpg`)
  } catch (error) {
    ElMessage.error(error?.message || '导出失败，请稍后重试')
  }
}

const KIND_LABELS = {
  story: { title: '故事核心', sub: '作品资料 · 故事核心', section: 'storyCore' },
  world: { title: '世界与规则', sub: '作品资料 · 世界与规则', section: 'world' },
  characters: { title: '主要人物', sub: '', section: 'characters' },
  character: { title: '人物档案', sub: '', section: 'characters' },
  items: { title: '关键物品', sub: '作品资料 · 创作台账', section: 'items' },
  item: { title: '物品详情', sub: '作品资料 · 关键物品', section: 'items' },
  outline: { title: '作品大纲', sub: '作品资料 · 故事结构与悬念', section: 'outline' }
}
const focusedCharacter = computed(() => props.blueprint.characters.find(character => character.key === props.focusKey) || null)
const focusedItem = computed(() => props.blueprint.items.find(item => item.key === props.focusKey) || null)
const heading = computed(() => {
  const base = KIND_LABELS[props.kind] || KIND_LABELS.story
  if (props.kind === 'characters') return { title: base.title, sub: `作品资料 · ${props.blueprint.characters.length} 位主要人物` }
  if (props.kind === 'character') return { title: base.title, sub: `人物档案 · ${focusedCharacter.value?.role || '身份待补充'}` }
  if (props.kind === 'items') return { title: base.title, sub: `作品资料 · ${props.blueprint.items.length} 件关键物品` }
  if (props.kind === 'item') return { title: focusedItem.value?.name || base.title, sub: '作品资料 · 关键物品' }
  return base
})
const shownCharacters = computed(() => props.kind === 'character' ? (focusedCharacter.value ? [focusedCharacter.value] : []) : props.blueprint.characters)
const shownItems = computed(() => props.kind === 'item' ? (focusedItem.value ? [focusedItem.value] : []) : props.blueprint.items)

// 单独整理等聚焦视图的返回：记录弹窗打开态下的上一个视图；直接打开（无上一页）时不显示返回。
const backTo = ref(null)
watch(() => [props.modelValue, props.kind, props.focusKey], ([open, kind, key], old) => {
  if (!open || !old || !old[0]) {
    backTo.value = null
    return
  }
  backTo.value = { kind: old[1], key: old[2] || '' }
})
const canBack = computed(() => Boolean(backTo.value) && ['character', 'item'].includes(props.kind))
const backLabel = computed(() => (['characters', 'items'].includes(backTo.value?.kind) ? '‹ 返回列表' : '‹ 返回'))
function goBack() {
  if (!backTo.value) return
  emit('focus', { kind: backTo.value.kind, key: backTo.value.key })
}

// 弹窗换目标时清空上一次的调整意见，避免串到另一项。
watch(() => [props.kind, props.focusKey, props.modelValue], () => { if (props.modelValue) instruction.value = '' })

function close() { emit('update:modelValue', false) }
function regenerate() { emit('regenerate', instruction.value.trim()) }
</script>

<style scoped>
.head-left { display: flex; align-items: flex-start; gap: 12px; }
.modal-back { flex: none; margin-top: 2px; }
.gen-bar { display: flex; align-items: center; gap: 8px; margin-top: 8px; flex-wrap: wrap; }
.redo-views { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: var(--ink-3); }
.style-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; padding: 10px 12px; border: 1px dashed var(--line, #d8d3c8); border-radius: 10px; background: var(--paper-2, #faf8f4); }
.style-bar-label { font-weight: 600; }
.style-select { padding: 6px 10px; border: 1px solid var(--line, #d8d3c8); border-radius: 8px; background: #fff; font: inherit; }
.style-bar-hint { color: var(--muted, #8a8577); font-size: 12px; }
.gen-error { font-size: 12px; color: var(--cinnabar); }
.gen-hint { font-size: 12px; color: var(--ink-3); margin: 4px 0 0; }
.item-image { max-width: 100%; border-radius: 8px; border: 1px solid var(--el-border-color-lighter, var(--rule)); }
.id-photo { margin-top: 10px; }
.id-photo .id-image { width: 148px; }
.id-photo .tv-cap { text-align: center; }
.gallery-modal { width: min(860px, 94vw); }
.gallery-filter { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; flex-wrap: wrap; }
.gallery-filter select, .gallery-filter input { height: 32px; padding: 0 8px; border: 1px solid var(--el-border-color, var(--rule)); border-radius: 6px; background: var(--paper, #fff); color: inherit; }
.gallery-filter input { flex: 1; min-width: 160px; }
.gallery-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.gallery-pager { display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 14px; }
.gallery-page-info { font-size: 12px; color: var(--ink-2, inherit); }
.gallery-item { display: flex; flex-direction: column; gap: 6px; padding: 8px; border: 1px solid var(--el-border-color-lighter, var(--rule)); border-radius: 8px; background: transparent; color: inherit; cursor: pointer; text-align: left; }
.gallery-item:hover { border-color: var(--el-color-primary, var(--cinnabar)); }
.gallery-item.picked { border-color: var(--cinnabar, #c0392b); box-shadow: 0 0 0 2px var(--cinnabar, #c0392b) inset; }
.gallery-trio { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; width: 100%; aspect-ratio: 27 / 26; }
.gallery-trio img { width: 100%; height: 100%; object-fit: cover; border-radius: 4px; background: #fff; }
.gallery-name { font-size: 12px; color: var(--ink-2, inherit); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.prompt-modal { width: min(680px, 94vw); }
.prompt-types { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.prompt-input { box-sizing: border-box; width: 100%; padding: 10px 12px; border: 1px solid var(--line, #d8d3c8); border-radius: 10px; background: var(--paper, #fff); color: inherit; font: inherit; line-height: 1.7; resize: vertical; }
</style>
