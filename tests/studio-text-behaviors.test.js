import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function source(path) {
  return readFile(new URL(path, import.meta.url), 'utf8')
}

test('章节文本从右上角打开唯一的保存抽屉', async () => {
  const tabs = await source('../src/views/works/studio/ChapterTabs.vue')
  const textSection = tabs.split("tab === 'text'")[1].split("tab === 'storyboard'")[0]
  const saveCalls = textSection.match(/emit\('save', 'text'\)/g) || []
  assert.equal(saveCalls.length, 1, '章节文本页只保留一个保存入口')
  assert.match(textSection, /class="save-drawer"/)
  assert.match(textSection, /aria-expanded="drawerOpen"/)
  assert.match(textSection, /aria-controls="chapter-text-save-drawer"/)
  assert.match(textSection, /正文约 \{\{ textWords \}\} 字/)
  assert.match(textSection, /保存中…/)
  assert.match(textSection, /class="chapter-text-head"[\s\S]*class="save-drawer"[\s\S]*class="editor-wrap"/)
})

test('保存抽屉支持 Escape 与点击外部收起，并跟随正文脏状态', async () => {
  const tabs = await source('../src/views/works/studio/ChapterTabs.vue')
  assert.match(tabs, /textDirty: Boolean/)
  assert.match(tabs, /event\.key !== 'Escape'/)
  assert.match(tabs, /pointerdown/)
  assert.match(tabs, /drawerStateText/)
  assert.match(tabs, /有未保存的修改/)
})

test('保存抽屉模板绑定的是 textDirty，而非未定义的裸 dirty，且触发入口为三点图标按钮', async () => {
  const tabs = await source('../src/views/works/studio/ChapterTabs.vue')
  const template = tabs.split('</template>')[0]
  assert.match(template, /:class="\{ on: drawerOpen, dirty: textDirty, saving \}"/)
  assert.match(template, /v-if="!saving && textDirty" class="save-drawer-dot on"/)
  assert.match(template, /:class="\{ dirty: textDirty \}"/)
  assert.match(template, /class="save-drawer-more"/)
  const triggerHtml = template.split('class="save-drawer-trigger"')[1].split('</button>')[0]
  assert.ok(!triggerHtml.includes('保存文本'), '抽屉触发按钮本身不应直接显示保存文案')
  // 模板里不允许出现裸 dirty（dirty: textDirty 这类绑定除外）。
  assert.ok(!/\bdirty\b(?!\s*:)/.test(template.replace(/dirty:\s*textDirty/g, '')), '模板不应直接引用未定义的 dirty')
})

test('章节顶部目录在标头内水平居中显示', async () => {
  const css = await source('../src/assets/styles/studio.css')
  assert.match(css, /\.tab-row \{[^}]*display: grid;[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, auto\) minmax\(max-content, 1fr\)/)
  assert.match(css, /\.view-tabs \{[^}]*grid-column: 2;[^}]*justify-self: center/)
  assert.match(css, /\.tab-actions \{[^}]*grid-column: 3;[^}]*justify-self: end/)
})

test('空白提示语中的 AI 入口打开右侧 AI 创作抽屉', async () => {
  const studio = await source('../src/views/works/studio/Studio.vue')
  assert.match(studio, /@ai-create="openAiCreate"/)
  assert.match(studio, /function openAiCreate\(\)[\s\S]*?aiOpen\.value = true/)
  assert.match(studio, /:text-dirty="dirty\.text"/)
  const tabs = await source('../src/views/works/studio/ChapterTabs.vue')
  assert.match(tabs, /ai-prompt-clickable/)
  assert.match(tabs, /@ai-prompt-click="emit\('ai-create'\)"/)
})

test('ScriptEditor 默认保留原生占位符，仅在可点击模式下自绘提示', async () => {
  const editor = await source('../src/components/ScriptEditor.vue')
  assert.match(editor, /aiPromptClickable: Boolean/)
  assert.match(editor, /placeholder: props\.aiPromptClickable \? '' : '在这里写下第一幕。/)
  assert.match(editor, /const showFirstDraftHint = computed\(\(\) => props\.aiPromptClickable && blank\.value && !composing\.value\)/)
  assert.match(editor, /addEventListener\('compositionstart', onCompositionStart\)/)
  assert.match(editor, /class="ai-prompt-link"[\s\S]*?:disabled="readOnly \|\| disabled"/)
  // 其他复用方（如 ChapterEditor）不传该 prop，不应出现提示层。
  const chapterEditor = await source('../src/components/ChapterEditor.vue')
  assert.ok(!chapterEditor.includes('ai-prompt-clickable'))
})

test('人物 / 物品卡片与关系区块共用居中容器宽度', async () => {
  const css = await source('../src/assets/styles/studio.css')
  const cardGrid = css.split('.v3-scope .card-grid {')[1].split('}')[0]
  assert.match(cardGrid, /width: 100%/)
  assert.match(cardGrid, /margin-inline: auto/)
  assert.match(cardGrid, /max-width: 1000px/)
  const relBlock = css.split('.v3-scope .rel-block {')[1].split('}')[0]
  assert.match(relBlock, /width: 100%/)
  assert.match(relBlock, /margin: 26px auto 0/)
})

test('侧栏目录与章节顶部标签按层级放大字号', async () => {
  const css = await source('../src/assets/styles/studio.css')
  assert.match(css, /\.nav-item \{[^}]*font-size: 15px/)
  assert.match(css, /\.work-menu button,\r?\n\.v3-scope \.work-menu select \{[^}]*font-size: 14px/)
  assert.match(css, /\.dir-label \{[^}]*font-size: 12px/)
  assert.match(css, /\.sub-group \{[^}]*font-size: 12px/)
  assert.match(css, /\.sub-item b \{[^}]*font-size: 14px/)
  assert.match(css, /\.sub-item span \{[^}]*font-size: 14px/)
  assert.match(css, /\.ch-status i \{[^}]*width: 18px; height: 18px;[^}]*font-size: 10\.5px/)
  assert.match(css, /\.view-tabs button \{[^}]*font-size: 15px/)
})

test('侧栏「开始创作」位于作品资料之前，作为独立主按钮，原「结构与章节」分组下线', async () => {
  const sidebar = await source('../src/views/works/studio/StudioSidebar.vue')
  const template = sidebar.split('</template>')[0]
  assert.ok(!template.includes('结构与章节'), '不应再保留「结构与章节」分组标签')
  assert.ok(!/>\s*作品大纲\s*</.test(template), '原「作品大纲」普通导航项应改为「开始创作」')
  assert.ok(!/class="nav-item"[\s\S]{0,160}?作品大纲/.test(template), '「作品大纲」不应复用普通 nav-item 形态')
  assert.match(template, /class="start-create"[\s\S]*?@click="emit\('navigate', 'outline'\)"[\s\S]*?开始创作/)
  assert.match(template, /:class="\{ active: activeView === 'outline' \|\| activeView === 'chapter' \}"/)
  const startAt = template.indexOf('class="start-create"')
  const infoAt = template.indexOf('>作品资料<')
  const workInfoAt = template.indexOf('class="work-info"')
  assert.ok(startAt > workInfoAt, '「开始创作」应排在作品信息区之后')
  assert.ok(startAt < infoAt, '「开始创作」应排在「作品资料」分组之前')
  assert.match(sidebar, /点「开始创作」查看章节与新建/)
  const css = await source('../src/assets/styles/studio.css')
  const button = css.split('.v3-scope .start-create {')[1].split('}')[0]
  assert.match(button, /background: var\(--indigo\)/)
  assert.match(button, /color: #fff/)
  assert.match(button, /padding: 13px 14px/)
  assert.match(css, /\.v3-scope \.start-create\.active \{[^}]*inset 0 0 0 2px/)
  // 窄屏横向侧栏：按钮与其它导航项同排，不撑满宽度、不折行。
  const mobile = css.split('@media (max-width: 760px)')[1]
  assert.match(mobile, /\.v3-scope \.start-create \{[^}]*width: auto; flex: none;[^}]*white-space: nowrap/)
})

test('章节分镜空白提示语含可点击 AI 入口，并支持输入法组合与只读禁用', async () => {
  const tabs = await source('../src/views/works/studio/ChapterTabs.vue')
  const section = tabs.split("tab === 'storyboard'")[1].split("tab === 'cast'")[0]
  assert.match(section, /class="storyboard-shell"/)
  const shellBlock = section.split('class="storyboard-shell"')[1].split('class="row-actions')[0]
  assert.match(shellBlock, /<div v-if="showStoryboardHint" class="first-draft-hint storyboard-hint">/, '空白提示层必须放在 position:relative 的 storyboard-shell 内并由 showStoryboardHint 控制')
  assert.match(section, /ref="shotArea"[\s\S]*?\/>/)
  assert.ok(!/placeholder=/.test(section), '分镜不再使用原生 placeholder')
  assert.match(section, /class="ai-prompt-link" :disabled="!canEdit" @click\.stop="emit\('ai-create'\)"/)
  assert.match(section, /让 AI 把本章拆成分镜/)
  assert.match(section, /还没有分镜。可以/)
  assert.match(section, /按镜头逐行写，例如：/)
  assert.match(section, /@compositionstart="onStoryboardCompositionStart"/)
  assert.match(section, /@compositionend="onStoryboardCompositionEnd"/)
  assert.match(tabs, /const showStoryboardHint = computed\(\(\) => shotBlank\.value && !shotComposing\.value\)/)
  assert.match(tabs, /function onStoryboardCompositionStart\(\) \{ shotComposing\.value = true \}/)
  const css = await source('../src/assets/styles/studio.css')
  const shell = css.split('.v3-scope .storyboard-shell {')[1].split('}')[0]
  assert.match(shell, /position: relative/)
  assert.match(shell, /flex: 1 0 auto/)
  assert.match(css, /\.v3-scope \.storyboard-hint \{[^}]*font-size: 16px/)
  // 提示层不拦截点击、只有按钮可点；分镜 AI 抽屉按 tab 切换模式。
  const creation = await source('../src/assets/styles/creation.css')
  assert.match(creation, /\.first-draft-hint \{[^}]*pointer-events: none/)
  assert.match(creation, /\.first-draft-hint \.ai-prompt-link \{[^}]*pointer-events: auto/)
  const studio = await source('../src/views/works/studio/Studio.vue')
  assert.match(studio, /const aiMode = computed\(\(\) => tab\.value === 'storyboard' \? 'storyboard' : 'text'\)/)
})
