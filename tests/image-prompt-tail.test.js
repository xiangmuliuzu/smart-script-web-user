import test from 'node:test'
import assert from 'node:assert/strict'
import { renderTemplate, withTail, characterViewPrompt, itemViewPrompt } from '../src/utils/assetImage.js'

// 管理端画风组的真实形态：整行写完，结尾常跟「补充要求：」这类可空标签。
const STYLE_TEMPLATE = '真人角色定妆照（character reference photo）：竖幅全身立姿，画面中必须有且仅有该角色'
  + '——{{viewCaption}}。角色：{{name}}{{meta}}。外观设定：{{appearance}}。'
  + '视角要求：{{direction}}。画面：纯白无缝影棚背景，均匀专业布光。'

test('画风模板留空补充说明时不会吃掉整条提示词', () => {
  const rendered = renderTemplate(`${STYLE_TEMPLATE}补充要求：{{notes}}`, {
    viewCaption: '正面全身立绘',
    name: '林九',
    meta: '（28/男），身份：镖师',
    appearance: '瘦高，黑色劲装',
    direction: '正面朝向镜头',
    notes: ''
  })
  assert.ok(rendered.length > 100, '提示词主体必须保留')
  assert.ok(!rendered.includes('补充要求'), '空补充要求不留残标签')
})

test('画风与补充要求追加到模板末尾', () => {
  const base = renderTemplate(STYLE_TEMPLATE, {
    viewCaption: '正面全身立绘', name: '林九', meta: '', appearance: '瘦高', direction: '正面朝向镜头'
  })
  const prompt = withTail(base, '写实', '眼角有一道疤')
  const lines = prompt.split('\n')
  assert.equal(lines[lines.length - 2], '整体画风：写实')
  assert.equal(lines[lines.length - 1], '补充要求：眼角有一道疤')
})

test('模板里已写过同名标签时不重复追加', () => {
  const inlined = `${STYLE_TEMPLATE}整体画风：{{style}}。补充要求：{{notes}}`
  const vars = {
    viewCaption: '正面全身立绘', name: '林九', meta: '', appearance: '瘦高', direction: '正面朝向镜头',
    style: '水墨', notes: '披风'
  }
  const prompt = withTail(renderTemplate(inlined, vars), vars.style, vars.notes)
  assert.equal(prompt.match(/整体画风/g).length, 1)
  assert.equal(prompt.match(/补充要求/g).length, 1)
  assert.ok(prompt.includes('整体画风：水墨'))
  assert.ok(prompt.includes('补充要求：披风'))
})

test('未知占位符原样保留，便于发现管理端配错的变量名', () => {
  assert.equal(renderTemplate('角色：{{unknown}}', {}), '角色：{{unknown}}')
})

const CARD = { name: '林九', age: '28', gender: '男', role: '镖师', appearance: '瘦高，黑色劲装，腰悬铜牌' }

test('内置人物提示词把远景全身构图要求写在开头并收口', () => {
  const front = characterViewPrompt(CARD, 'front')
  assert.ok(front.startsWith('【构图硬要求·最高优先级】'), '构图硬要求必须在首位（模型对开头最敏感）')
  assert.ok(front.includes('远景全身镜头'), '要写镜头语言，而不是只写严禁裁切')
  assert.ok(front.includes('12%') && front.includes('18%'), '留白要给可执行的百分比')
  assert.ok(front.trimEnd().endsWith('最终构图确认：头顶上方与鞋底下方均为连续纯白空白，人物完整、居中，没有被画面任何一条边缘切断。')
    || front.includes('最终构图确认'), '末尾收口复述构图')
  const side = characterViewPrompt(CARD, 'side')
  assert.ok(side.includes('机位与景别保持与参考图一致或更远'), '参考视角必须禁止镜头推近')
})

test('内置道具提示词同样前置构图硬要求', () => {
  const text = itemViewPrompt({ name: '铜令牌', desc: '手掌大的青铜令牌，边缘磨损', state: '沾血' }, 'front')
  assert.ok(text.startsWith('【构图硬要求·最高优先级】'))
  assert.ok(text.includes('道具完整轮廓全部入画'))
  assert.ok(text.includes('最终构图确认'))
})

// 生图要求改为每次生成前在输入框里现场填写，档案里不再有持久保存的「生图备注」。
test('本次填写的生图要求拼进人物提示词末尾', () => {
  const prompt = characterViewPrompt(CARD, 'front', { notes: '左眼下有一道疤' })
  const lines = prompt.split('\n')
  assert.ok(!prompt.slice(0, -lines[lines.length - 1].length).includes('左眼下有一道疤'), '要求只出现在末尾，不混进人物信息主体')
  assert.equal(lines[lines.length - 1], '补充要求：左眼下有一道疤')
})

test('本次填写的生图要求拼进物品提示词末尾', () => {
  const prompt = itemViewPrompt({ name: '铜令牌', desc: '青铜令牌' }, 'front', { notes: '边缘磨损见铜绿' })
  assert.ok(prompt.split('\n').includes('补充要求：边缘磨损见铜绿'))
})

test('档案里残留的旧备注不再进提示词', () => {
  assert.ok(!characterViewPrompt({ ...CARD, note: '披风' }, 'front').includes('披风'))
  assert.ok(!itemViewPrompt({ name: '铜令牌', desc: '青铜令牌', note: '披风' }, 'front').includes('披风'))
})

test('画风在前、本次要求在后，只出现一次补充要求', () => {
  const prompt = characterViewPrompt(CARD, 'front', { style: '水墨', notes: '眼角有疤' })
  const lines = prompt.split('\n')
  assert.equal(lines[lines.length - 1], '补充要求：眼角有疤')
  assert.ok(lines[lines.length - 2] === '整体画风：水墨')
  assert.equal(prompt.match(/补充要求：/g).length, 1)
})

test('没填要求时不留空的补充要求标签', () => {
  assert.ok(!characterViewPrompt(CARD, 'front').includes('补充要求'))
  assert.ok(!itemViewPrompt({ name: '铜令牌', desc: '青铜令牌' }, 'front').includes('补充要求'))
})
