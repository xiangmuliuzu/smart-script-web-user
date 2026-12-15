<template>
  <aside class="ai-panel" :class="{ closed: !modelValue }" aria-label="AI 创作" :aria-hidden="!modelValue">
    <div class="ai-panel-inner">
      <div class="ai-panel-head">
        <div>
          <h2>{{ mode === 'text' ? 'AI 创作 · 章节文本' : 'AI 创作 · 章节分镜' }}</h2>
          <div class="ctx">{{ chapterLabel }}</div>
        </div>
        <button class="collapse" type="button" title="收起" aria-label="收起 AI 创作" @click="emit('update:modelValue', false)">»</button>
      </div>
      <div class="ai-panel-body">
        <template v-if="applied">
          <p class="typing">已{{ mode === 'text' ? '插入正文' : '应用到分镜页' }}，可直接保存本章。</p>
          <div class="ai-actions">
            <button class="btn sm" type="button" @click="reset">继续生成</button>
            <button class="btn quiet sm" type="button" @click="emit('update:modelValue', false)">收起</button>
          </div>
        </template>
        <template v-else-if="preview || generating">
          <div class="ai-result" aria-live="polite">
            <div class="rh">{{ generating ? '正在生成…' : (mode === 'text' ? `AI 草稿 · 第 ${chapterNo} 章` : shotNo > 0 ? `AI 优化 · 第 ${String(shotNo).padStart(2, '0')} 镜` : `AI 分镜 · 第 ${chapterNo} 章`) }}</div>
            <div class="preview">{{ preview }}</div>
          </div>
          <p v-if="error" class="note bad" role="alert">{{ error }}</p>
          <div class="ai-actions">
            <button class="btn sm" type="button" :disabled="generating || !preview.trim() || !canEdit" @click="apply">
              {{ mode === 'text' ? '插入到正文' : shotNo > 0 ? '替换第 ' + String(shotNo).padStart(2, '0') + ' 镜' : '应用到分镜页' }}
            </button>
            <button class="btn sm ghost" type="button" :disabled="generating" @click="generate">重新生成</button>
            <button class="btn quiet sm" type="button" :disabled="generating" @click="reset">丢弃</button>
          </div>
          <p class="notice-line">{{ mode === 'storyboard' ? '分镜生成完成后会自动应用到分镜页；整章重做会替换原有分镜（生成前会先确认）。' : 'AI 结果只在你确认后写入，不会直接覆盖已有内容。' }}</p>
        </template>
        <template v-else>
          <div class="ai-label">参考范围</div>
          <div class="refs" role="group" aria-label="参考范围">
            <span class="ref" :class="{ on: refs.work }" tabindex="0" role="checkbox" :aria-checked="refs.work" @click="refs.work = !refs.work" @keydown.enter.prevent="refs.work = !refs.work"><i aria-hidden="true"></i>作品资料</span>
            <span class="ref" :class="{ on: refs.summary }" tabindex="0" role="checkbox" :aria-checked="refs.summary" @click="refs.summary = !refs.summary" @keydown.enter.prevent="refs.summary = !refs.summary"><i aria-hidden="true"></i>内容概要</span>
            <span class="ref" :class="{ on: refs.prev }" tabindex="0" role="checkbox" :aria-checked="refs.prev" @click="refs.prev = !refs.prev" @keydown.enter.prevent="refs.prev = !refs.prev"><i aria-hidden="true"></i>上一章</span>
          </div>
          <div class="ai-label">模型</div>
          <select v-model="modelId" class="ai-select" aria-label="模型">
            <option value="">默认模型</option>
            <option v-for="item in modelOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>
          <div class="ai-label">导演 Skill</div>
          <div class="skill-row">
            <select v-model="skillId" class="ai-select" aria-label="导演 Skill">
              <option value="">默认导演</option>
              <option v-for="item in skillOptions" :key="item.id" :value="String(item.id)">{{ item.skillName }}</option>
            </select>
            <button v-if="skillId" class="btn quiet sm" type="button" @click="skillDialogOpen = true">查看/编辑内容</button>
          </div>
          <template v-if="mode === 'storyboard'">
            <div class="ai-label">目标分镜</div>
            <select v-model.number="shotNo" class="ai-select" aria-label="目标分镜">
              <option :value="0">整章重新拆镜</option>
              <option v-for="no in shotOptions" :key="no" :value="no">只重做第 {{ String(no).padStart(2, '0') }} 镜</option>
              <option v-if="shotNo > 0 && !shotOptions.includes(shotNo)" :value="shotNo">第 {{ String(shotNo).padStart(2, '0') }} 镜（来自分镜卡片）</option>
            </select>
            <div class="ai-label">分镜风格模板</div>
            <select v-model="styleKey" class="ai-select" aria-label="分镜风格模板">
              <option v-if="!styles.length" value="">默认风格（电影感）</option>
              <option v-for="item in styles" :key="item.key" :value="item.key">{{ item.name }}</option>
            </select>
            <textarea
              v-if="styles.length"
              v-model="stylePromptText"
              class="style-prompt-input"
              rows="6"
              aria-label="风格提示词"
              placeholder="选择风格模板后，这里展示模板的提示词原文，可修改后生成（只影响本次生成）"
            />
            <div v-if="styles.length" class="style-prompt-row">
              <span class="style-hint">上方是模板提示词原文，可直接修改后生成，只影响本次生成；也可点「恢复模板原文」还原。</span>
              <button
                v-if="stylePromptText !== stylePrompt"
                type="button"
                class="btn quiet sm"
                @click="stylePromptText = stylePrompt"
              >恢复模板原文</button>
            </div>
          </template>
          <div class="ai-label">{{ mode === 'text' ? '写作要求' : '分镜要求' }}</div>
          <textarea
            v-model="instruction"
            aria-label="写作要求"
            :placeholder="mode === 'text' ? '例如：把冲突提前，结尾更悬疑，保持人物对白自然。' : '例如：按本章生成 5 个分镜，标注景别与运镜。'"
          />
          <div class="chips">
            <button v-for="chip in chips" :key="chip" class="chip" type="button" @click="fillAi(chip)">{{ chip }}</button>
          </div>
          <button class="btn block" type="button" :disabled="!canEdit" style="margin-top: 6px" @click="generate">
            ✦ {{ mode === 'text' ? '生成正文草稿' : '生成章节分镜' }}
          </button>
          <p v-if="!canEdit" class="notice-line">作品审核中或当前账号无编辑权限，AI 创作暂不可用。</p>
          <div class="ai-result">
            <div class="rh">结果预览</div>
            {{ mode === 'storyboard' ? '分镜生成完成后会自动应用到分镜页，不需要再手动确认；已有分镜会在生成前先确认删除。' : '生成结果会先显示在这里，确认后再插入正文，不会直接覆盖你的内容。' }}
          </div>
          <div v-if="quota != null" class="ai-quota">
            <span>剩余积分</span><b>{{ quota }}</b>
            <small>按实际 token 扣减</small>
            <button class="btn quiet sm" type="button" @click="emit('recharge')">充值</button>
          </div>
        </template>
      </div>
    </div>
    <AiSkillFilesDialog v-model="skillDialogOpen" :skill-id="skillId" :skill-name="skillNameOf" />
  </aside>
</template>
<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import { request } from '../../../auth.js'
import { usePortal } from '../../../utils/portal.js'
import { studioStoryboardScript, studioWritePrompt } from '../../../utils/blueprint.js'
import AiSkillFilesDialog from '../../../components/ai/AiSkillFilesDialog.vue'

// 右侧滑出式 AI 创作抽屉：文本/分镜两种模式，生成结果先预览、确认后才写入
const props = defineProps({
  modelValue: Boolean,
  mode: { type: String, default: 'text' },
  work: Object,
  blueprint: Object,
  chapter: Object,
  ledger: Object,
  prevChapter: { type: String, default: '' },
  chapterNo: { type: Number, default: 1 },
  canEdit: Boolean,
  quota: { type: Number, default: null },
  currentContent: { type: String, default: '' },
  // 分镜页的可选镜号与当前镜号：单镜优化入口
  shots: { type: Array, default: () => [] },
  shotNo: { type: Number, default: 0 }
})
const emit = defineEmits(['update:modelValue', 'apply', 'used', 'recharge'])
const { api } = usePortal()

const refs = ref({ work: true, summary: true, prev: false })
// 模型与导演 Skill：与起稿页同一套用户端配置，选定后随生成请求下发。
const skills = ref([])
const modelChannels = ref([])
const skillId = ref('')
const modelId = ref('')
const skillDialogOpen = ref(false)
const skillOptions = computed(() => (skills.value || []).filter(skill => props.mode === 'text'
  ? (!skill.skillType || skill.skillType === 'write')
  : skill.skillType === 'storyboard'))
const modelOptions = computed(() => (modelChannels.value || []).flatMap(channel =>
  (channel.models || []).map(name => ({ value: name, label: `${channel.channelName} · ${name}${name === channel.defaultModel ? '（默认）' : ''}` }))
))
const skillNameOf = computed(() => skillOptions.value.find(skill => String(skill.id) === String(skillId.value))?.skillName || '')
async function loadAiOptions() {
  const tasks = []
  if (!skills.value.length && api.value?.listAiSkills) {
    tasks.push(api.value.listAiSkills().then(rows => { skills.value = rows }).catch(() => { skills.value = [] }))
  }
  if (!modelChannels.value.length && api.value?.listAiModels) {
    tasks.push(api.value.listAiModels().then(rows => { modelChannels.value = rows }).catch(() => { modelChannels.value = [] }))
  }
  if (tasks.length) await Promise.all(tasks)
}
// 分镜风格模板由管理端维护，这里只选用；请求时把模板原文随请求下发，避免生成过程中模板被改导致前后不一致。
const styles = ref([])
const styleKey = ref('')
const stylePending = ref(false)
const activeStyle = computed(() => styles.value.find(item => item.key === styleKey.value) || styles.value[0] || null)
const stylePrompt = computed(() => activeStyle.value?.content || '')
// 抽屉内可编辑的风格提示词：切换模板时同步为模板原文，用户修改只影响本次生成。
const stylePromptText = ref('')
watch([styleKey, styles], () => {
  stylePromptText.value = stylePrompt.value
}, { immediate: true })
async function loadStyles() {
  if (styles.value.length || stylePending.value) return
  if (!api.value?.generateStream) return
  stylePending.value = true
  try {
    const result = await request('/api/v1/content/ai/storyboard-styles')
    styles.value = Array.isArray(result?.data) ? result.data : (Array.isArray(result) ? result : [])
    if (!styleKey.value && styles.value.length) styleKey.value = styles.value[0].key
  } catch {
    styles.value = []
  } finally {
    stylePending.value = false
  }
}
watch(() => props.mode, mode => {
  if (skillId.value && !skillOptions.value.some(skill => String(skill.id) === String(skillId.value))) skillId.value = ''
  if (mode === 'storyboard') loadStyles()
  else { shotNo.value = 0 }
})
const instruction = ref('')
// 0 = 整章拆镜；>0 = 只重做该镜号
const shotNo = ref(0)
const shotOptions = computed(() => (Array.isArray(props.shots) ? props.shots : []).map(no => Number(no)).filter(no => no > 0))
const preview = ref('')
const generating = ref(false)
const error = ref('')
const applied = ref(false)
const lastRecordId = ref(null)

const TEXT_CHIPS = ['加强冲突', '补充声音细节', '保持人物一致', '结尾留悬念']
const SHOT_CHIPS = ['整体节奏克制', '突出声音线索', '增加一个空镜']
const chips = computed(() => props.mode === 'text' ? TEXT_CHIPS : SHOT_CHIPS)
const chapterLabel = computed(() => `第 ${props.chapterNo} 章 · ${props.chapter?.chapterTitle || '未命名章节'}`)

// 切 Tab / 切章时清空预览，避免把上一章的结果插到新章。
watch(() => [props.mode, props.chapterNo], () => reset())
// 打开时补一次风格模板：分镜页默认展开，首次打开可能还没拉过列表。
watch(() => props.modelValue, open => {
  if (!open) return
  loadAiOptions()
  if (props.mode === 'storyboard') loadStyles()
})
onMounted(() => {
  if (!props.modelValue) return
  loadAiOptions()
  if (props.mode === 'storyboard') loadStyles()
})

function reset() {
  preview.value = ''
  error.value = ''
  applied.value = false
  generating.value = false
  lastRecordId.value = null
  instruction.value = ''
}

function fillAi(text) {
  instruction.value = instruction.value ? `${instruction.value}；${text}` : text
}

function promptFor() {
  return studioWritePrompt({
    mode: props.mode === 'text' ? 'text' : 'storyboard',
    refs: refs.value,
    work: props.work,
    blueprint: props.blueprint,
    chapter: props.chapter,
    ledger: props.ledger,
    prevChapter: props.prevChapter,
    instruction: instruction.value
  })
}

async function generate() {
  if (generating.value || !props.canEdit) return
  // 整章重做已有分镜：先让用户确认删除原分镜，生成完成后自动整表替换（不再手动应用）。
  if (props.mode === 'storyboard' && shotNo.value === 0 && String(props.currentContent || '').trim()) {
    try {
      await ElMessageBox.confirm('重新生成将删除现有分镜，生成完成后自动替换。确认继续？', '确认重新生成', { confirmButtonText: '确认删除并重新生成', cancelButtonText: '取消', type: 'warning' })
    } catch { return }
  }
  error.value = ''
  preview.value = ''
  applied.value = false
  generating.value = true
  let succeeded = false
  try {
    if (!api.value?.generateStream) throw new Error('AI 服务暂不可用')
    if (props.mode === 'text') {
      const result = await api.value.generateStream('write', {
        prompt: promptFor(),
        type: 'script',
        workId: props.work?.workId || undefined,
        skillId: skillId.value ? Number(skillId.value) : undefined,
        model: modelId.value || undefined
      }, delta => { preview.value += delta })
      if (result?.recordId) lastRecordId.value = result.recordId
      if (!preview.value.trim() && result?.content) preview.value = result.content
    } else {
      const script = studioStoryboardScript({
        refs: refs.value,
        work: props.work,
        blueprint: props.blueprint,
        chapter: props.chapter,
        ledger: props.ledger,
        prevChapter: props.prevChapter,
        currentContent: props.currentContent,
        instruction: instruction.value
      })
      const result = await api.value.generateStream('storyboard', {
        script,
        workId: props.work?.workId || undefined,
        chapterTitle: props.chapter?.chapterTitle || undefined,
        stylePrompt: stylePromptText.value.trim() || undefined,
        skillId: skillId.value ? Number(skillId.value) : undefined,
        model: modelId.value || undefined
      }, delta => { preview.value += delta })
      if (result?.recordId) lastRecordId.value = result.recordId
      if (!preview.value.trim() && result?.content) preview.value = result.content
    }
    if (!preview.value.trim()) throw new Error('本次未返回生成内容，请重试')
    succeeded = true
  } catch (failure) {
    // 已收到的内容保留，方便用户手工取用；错误只提示不吞掉正文。
    error.value = preview.value.trim()
      ? `生成中断，已保留收到的内容：${failure.message || '请重试'}`
      : (failure.message || 'AI 生成失败，请稍后重试')
  } finally {
    generating.value = false
    // 分镜生成成功即自动应用到分镜页（整章替换 / 单镜替换），不再手动点「应用」；
    // 中途失败保留预览，走手动应用兜底。
    if (succeeded && props.mode === 'storyboard') apply()
    emit('used')
  }
}

function apply() {
  if (!preview.value.trim()) return
  emit('apply', { mode: props.mode, content: preview.value, recordId: lastRecordId.value, shotNo: shotNo.value })
  applied.value = true
}

// 分镜页某一镜点「AI 优化」：带着该镜镜号打开抽屉，生成后只替换这一行。
watch(() => [props.shotNo, props.modelValue], ([no, open]) => {
  if (open && props.mode === 'storyboard' && Number(no) > 0) {
    shotNo.value = Number(no)
    reset()
    loadStyles()
  }
}, { immediate: true })
</script>

<style scoped>
.skill-row { display: flex; align-items: center; gap: 8px; }
.skill-row .ai-select { flex: 1; min-width: 0; }
.skill-row .btn { flex: 0 0 auto; white-space: nowrap; }
.style-prompt-input { width: 100%; margin-top: 6px; padding: 8px 10px; border: 1px solid var(--el-border-color, var(--rule)); border-radius: 6px; background: #fff; color: inherit; font: inherit; font-size: 12.5px; line-height: 1.6; resize: vertical; box-sizing: border-box; }
.style-prompt-row { display: flex; align-items: flex-start; gap: 8px; margin-top: 4px; }
.style-prompt-row .style-hint { flex: 1; }
.style-prompt-row .btn { flex: 0 0 auto; }
</style>
