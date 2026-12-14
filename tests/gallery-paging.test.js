// 图库素材分页：每页固定 12 组（4 列 × 3 行），翻页口径来自后端 total。
// 同时守住新信封 {list,total} 与旧数组载荷两种形态——后端发布顺序不影响前端能否翻页。
import test from 'node:test'
import assert from 'node:assert/strict'
import { portal } from '../src/portal.js'
import { listGalleryAssets } from '../src/api/creator.js'

const storage = new Map([[portal.tokenKey, 'test-user-token']])
globalThis.localStorage = {
  getItem: key => storage.get(key) || null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key)
}

const group = id => ({ id, name: '素材' + id, style: '2d', views: { front: 'f', side: 's', back: 'b' } })

test('图库按页取数并回传总数', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options })
    return { ok: true, status: 200, json: async () => ({ code: 200, data: { total: 40, list: [group(1), group(2)] } }) }
  }
  const page = await listGalleryAssets({ style: '2d', keyword: '中年', page: 2 })
  assert.equal(page.total, 40)
  assert.equal(page.list.length, 2)
  const query = new URL(calls[0].url, 'http://localhost').searchParams
  assert.equal(query.get('page'), '2')
  assert.equal(query.get('pageSize'), '12')
  assert.equal(query.get('style'), '2d')
  assert.equal(query.get('keyword'), '中年')
})

test('旧包直接返回数组时仍能分页展示', async () => {
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ code: 200, data: [group(1), group(2), group(3)] }) })
  const page = await listGalleryAssets({ page: 1 })
  assert.equal(page.list.length, 3)
  assert.equal(page.total, 3)
})

test('空白筛选条件不下发', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options })
    return { ok: true, status: 200, json: async () => ({ code: 200, data: { total: 0, list: [] } }) }
  }
  await listGalleryAssets({ page: 3 })
  assert.equal(calls[0].url.includes('style='), false)
  assert.equal(calls[0].url.includes('keyword='), false)
  assert.equal(new URL(calls[0].url, 'http://localhost').searchParams.get('page'), '3')
})
