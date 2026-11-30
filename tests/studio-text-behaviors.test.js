import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function source(path) {
  return readFile(new URL(path, import.meta.url), 'utf8')
}

test('章节文本保存按钮只在右上角抽屉里出现，不再重复在底部', async () => {
  const tabs = await source('../src/views/works/studio/ChapterTabs.vue')
  const textSection = tabs.split("tab === 'text'")[1].split("tab === 'storyboard'")[0]
  const saveCalls = textSection.match(/emit\('save', 'text'\)/g) || []
  assert.equal(saveCalls.length, 1, '章节文本页只保留一个保存入口')
  assert.match(textSection, /class="save-drawer"/)
  assert.match(textSection, /aria-expanded="drawerOpen"/)
  assert.match(textSection, /aria-controls="chapter-text-save-drawer"/)
  assert.match(textSection, /正文约 \{\{ textWords \}\} 字/)
  assert.match(textSection, /保存中…/)
  assert.ok(!/row-actions[\s\S]*emit\('save', 'text'\)/.test(textSection), '底部不应再有保存按钮')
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
