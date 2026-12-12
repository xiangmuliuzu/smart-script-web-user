// 16.9：AI 使用记录按作品合并（PC 创作者端）。
//
// 覆盖：
//   - write-records 全量类型不再塌缩成 write，中文名与 workId 一并带出；
//   - groupAiRecords 把同一 work_id 的多次调用合成一条，散记录保持单条；
//   - AiCreate.vue 的「AI 使用记录」面板渲染合并条目、展开明细与删除入口。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as api from '../src/api/creator.js'

globalThis.localStorage = { getItem: () => 'record-test-token', setItem: () => {}, removeItem: () => {} }

const rows = [
  { recordId: 1899, workId: 216, writeType: 'chapter-meta', title: '《律政先锋》第2章', inputPrompt: '提取元信息', outputContent: '{"roles":[]}', tokensUsed: 300, status: 'success', createdAt: '2026-12-10 09:29:26' },
  { recordId: 1843, workId: 212, writeType: 'chapter-summary', title: '第5集：不代理了', inputPrompt: '生成本集简介', outputContent: '休庭之后，他只留下四个字。', tokensUsed: 210, status: 'success', createdAt: '2026-12-10 09:26:42' },
  { recordId: 1888, workId: 216, writeType: 'blueprint', title: '[起稿]《深夜便利店》', inputPrompt: '灵感：深夜便利店', outputContent: '{"status":"confirmed","workId":216}', tokensUsed: 1500, status: 'confirmed', createdAt: '2026-12-10 09:20:00' },
  { recordId: 1830, workId: 212, writeType: 'script', title: '第3集正文', inputPrompt: '写第3集', outputContent: '正文三段', tokensUsed: 900, status: 'success', createdAt: '2026-12-10 09:10:00' },
  { recordId: 900, workId: null, writeType: 'polish', title: '润色一段对话', inputPrompt: '他很生气地走了。', outputContent: '他攥紧拳头。', tokensUsed: 120, status: 'success', createdAt: '2026-12-10 08:00:00' },
]

test('write-records 保留原始类型与 workId，并给出中文标签', async t => {
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, status: 200, json: async () => ({ code: 200, data: { total: rows.length, list: rows } }) }))
  const { list: records } = await api.listAiRecordsPage({ page: 1, pageSize: 10 })
  assert.equal(records.length, 5)
  const byId = Object.fromEntries(records.map(r => [r.recordId, r]))
  assert.equal(byId[1899].type, 'chapter-meta')
  assert.equal(byId[1899].typeLabel, '章节元信息')
  assert.equal(byId[1899].workId, 216)
  assert.equal(byId[1830].type, 'script')
  assert.equal(byId[1830].typeLabel, '章节正文', 'script 不再塌缩成 write')
  assert.equal(byId[1843].typeLabel, '章节摘要')
  assert.equal(byId[900].workId, 0, '未回填 work_id 的记录归 0')
})

test('groupAiRecords：同作品合并为一条，散记录保持单条', () => {
  const groups = api.groupAiRecords([
    { recordId: 1899, workId: 216, type: 'chapter-meta', typeLabel: '章节元信息', title: '《深夜便利店》第2章', tokens: 300, createdAt: '2026-12-10 09:29:26' },
    { recordId: 1888, workId: 216, type: 'blueprint', typeLabel: '作品资料', title: '[起稿]《深夜便利店》', tokens: 1500, createdAt: '2026-12-10 09:20:00' },
    { recordId: 900, workId: 0, type: 'polish', typeLabel: '润色', title: '润色一段对话', tokens: 120, createdAt: '2026-12-10 08:00:00' },
  ])
  assert.equal(groups.length, 2)
  const [merged, single] = groups
  assert.equal(merged.key, 'work-216')
  assert.equal(merged.title, '深夜便利店', '标题取作品资料并去掉 [起稿]《》')
  assert.equal(merged.count, 2)
  assert.equal(merged.tokens, 1800)
  assert.deepEqual(merged.records.map(r => r.recordId), [1899, 1888])
  assert.equal(single.key, 'record-900')
  assert.equal(single.count, 1)
})

test('groupAiRecords：作品只有一条记录时不强行合并，按时间倒序', () => {
  const groups = api.groupAiRecords([
    { recordId: 5, workId: 212, type: 'storyboard', typeLabel: '分镜', title: '分镜', tokens: 50, createdAt: '2026-12-10 10:00:00' },
    { recordId: 6, workId: 213, type: 'chapter-summary', typeLabel: '章节摘要', title: '摘要', tokens: 60, createdAt: '2026-12-10 11:00:00' },
  ])
  assert.deepEqual(groups.map(g => g.key), ['record-6', 'record-5'])
})

test('「AI 使用记录」面板渲染合并条目、展开明细与删除入口', async () => {
  const aiCreate = await readFile(new URL('../src/views/works/ai/AiCreate.vue', import.meta.url), 'utf8')
  assert.match(aiCreate, /const historyGroups = computed\(\(\) => groupAiRecords\(historyRecords\.value\)\)/)
  assert.match(aiCreate, /v-for="group in historyGroups"/)
  assert.match(aiCreate, /group\.records\.length > 1 \? '一次创作'/)
  assert.match(aiCreate, /v-if="historyExpanded\.has\(group\.key\)"/)
  assert.match(aiCreate, /<em>输入<\/em>/)
  assert.match(aiCreate, /<em>输出<\/em>/)
  assert.match(aiCreate, /@click\.stop="removeHistory\(group\)"/)
  assert.match(aiCreate, /api\.value\.deleteAiRecords\(recordIds\)/)
  assert.match(aiCreate, /group\.records\.map\(record => record\.recordId\)/)
  assert.ok(!aiCreate.includes('historyLabels'), '旧的类型字典已删除，改用后端全量类型标签')
})
