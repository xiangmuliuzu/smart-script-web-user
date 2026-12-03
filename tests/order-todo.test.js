import test from 'node:test'
import assert from 'node:assert/strict'
import { effectScope } from 'vue'
import { loadTodoOrderPage, orderStepIndex } from '../src/utils/orderTodo.js'
import { useInboxPages } from '../src/utils/useInboxPages.js'

test('todo orders fetch only the requested page and retain the server total', async () => {
  const calls = []
  const api = { async listOrders(params) {
    calls.push(params)
    return { total: 127, rows: [{ orderId: params.pageNum, status: 'confirmed' }] }
  } }
  const first = await loadTodoOrderPage(api, 'seller')
  assert.equal(first.total, 127)
  assert.deepEqual(calls, [{ role: 'seller', todoOnly: true, pageNum: 1, pageSize: 10 }])
  const last = await loadTodoOrderPage(api, 'seller', { pageNum: 13, pageSize: 10 })
  assert.equal(last.rows[0].orderId, 13)
  assert.deepEqual(calls.map(call => call.pageNum), [1, 13])
  assert.equal(orderStepIndex('escrow_pending'), 1)
})

test('inbox switches to the newest requested category without preloading more pages', async () => {
  const scope = effectScope()
  const calls = []
  let resolveFirst
  const firstResult = new Promise(resolve => { resolveFirst = resolve })
  const inbox = scope.run(() => useInboxPages((category, params) => {
    calls.push({ category, ...params })
    if (category === 'all') return firstResult
    return Promise.resolve({ total: 127, rows: [params.pageNum] })
  }, () => {}))
  try {
    const first = inbox.load('all')
    await inbox.load('todo')
    resolveFirst({ total: 99, list: ['old notification'] })
    await first
    assert.deepEqual(calls, [
      { category: 'all', pageNum: 1, pageSize: 10 },
      { category: 'todo', pageNum: 1, pageSize: 10 }
    ])
    assert.deepEqual(inbox.rows.value, [1])
    assert.deepEqual(inbox.totals.value, { todo: 127 })
    await inbox.load('todo', 2)
    assert.deepEqual(inbox.rows.value, [2])
    assert.deepEqual(calls.at(-1), { category: 'todo', pageNum: 2, pageSize: 10 })
  } finally { scope.stop() }
})

test('order retrieval failures are surfaced for retry', async () => {
  await assert.rejects(loadTodoOrderPage({ listOrders: async () => { throw new Error('订单加载失败') } }, 'seller'), /订单加载失败/)
})
