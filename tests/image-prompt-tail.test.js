import test from 'node:test'
import assert from 'node:assert/strict'
import { renderTemplate, withTail } from '../src/utils/assetImage.js'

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
