import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// 运行组件的会话函数，接口响应顺序由测试控制。
const source = readFileSync(new URL('../src/views/panels/Cooperation.vue', import.meta.url), 'utf8')
const functions = ['selectSession', 'loadLatestQuote', 'loadQuoteHistory', 'loadChatMessages', 'doAcceptLatestQuote'].map(name => {
  const start = source.indexOf('async function ' + name + '(')
  assert.notEqual(start, -1)
  return source.slice(start, source.indexOf('\n}', start) + 2)
}).join('\n')

function session(api) {
  const state = Object.fromEntries([
    'chatSessionId', 'activeSessionInquiryId', 'sessionInquiry', 'latestQuote', 'chatInput',
    'chatMessages', 'chatLoading', 'chatError', 'quoteHistory', 'quoteHistoryOpen', 'historyTotal', 'historyError', 'quoteState'
  ].map(key => [key, { value: null }]))
  Object.assign(state, {
    api: { value: { getInquiry: async id => ({ inquiryId: id }), listChat: async () => [],
      getLatestQuote: async id => ({ quoteId: id, price: 100 }), listQuotes: async () => [], ...api } },
    disposed: false, canAcceptLatest: { value: true }, moneyFromFen: String,
    stopChatPoll() {}, startChatPoll() {}, nextTick() {}, scrollChatBottom() {}, asList: value => value,
    ElMessageBox: { confirm: async () => {} }, ElMessage: { warning() {} }
  })
  const actions = Function(...Object.keys(state),
    'let lastMsgId=0, quoteHistoryRequest=0, sessionVersion=0, quoteRequest=0;\n' +
    functions + '\nreturn { selectSession, doAcceptLatestQuote, loadLatestQuote }')(...Object.values(state))
  return { ...state, ...actions, open: id => actions.selectSession({ sessionId: id, inquiryId: id }) }
}

test('history is cleared when the next inquiry is offline', async () => {
  const view = session({ listQuotes: async id => {
    if (id === 2) throw Error('offline')
    return [{ quoteId: 11 }, { quoteId: 10 }]
  } })
  await view.open(1)
  view.quoteHistoryOpen.value = true
  await view.open(2)
  assert.deepEqual(view.quoteHistory.value, [])
  assert.equal(view.quoteHistoryOpen.value, false)
  assert.equal(view.historyError.value, true)
})

test('late quote cannot replace current inquiry or a newer visit to the same inquiry', async () => {
  const ready = Promise.withResolvers()
  const delayed = Promise.withResolvers()
  let first = true
  const view = session({ getLatestQuote: async id => {
    if (!first) return { quoteId: id }
    first = false
    ready.resolve()
    return delayed.promise
  } })
  const pending = view.open(1)
  await ready.promise
  await view.open(2)
  await view.open(1)
  delayed.resolve({ quoteId: 99 })
  await pending
  assert.equal(view.latestQuote.value.quoteId, 1)
})

test('changed quote cannot be accepted from an older confirmation', async () => {
  let accepted = false
  const view = session({ acceptQuote: async () => { accepted = true } })
  await view.open(1)
  view.ElMessageBox.confirm = async () => { view.latestQuote.value = { quoteId: 2, price: 200 } }
  await view.doAcceptLatestQuote()
  assert.equal(accepted, false)
})

test('failed refresh keeps the last quote until a successful retry', async () => {
  const view = session({})
  await view.open(1)
  view.api.value.getLatestQuote = async () => { throw Error('offline') }
  await view.loadLatestQuote()
  assert.equal(view.quoteState.value, 'error')
  assert.equal(view.latestQuote.value.price, 100)
  view.api.value.getLatestQuote = async () => ({ quoteId: 1, price: 120 })
  await view.loadLatestQuote()
  assert.equal(view.quoteState.value, 'ready')
  assert.equal(view.latestQuote.value.price, 120)
})

test('acceptance sends the price displayed to the user in fen', async t => {
  const { acceptQuote } = await import('../src/api/creator.js')
  const storage = globalThis.localStorage
  globalThis.localStorage = { getItem: () => 'test' }
  t.after(() => { globalThis.localStorage = storage })
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ code: 200, data: {} }))
  await acceptQuote(7, 12345)
  const [path, options] = fetch.mock.calls[0].arguments
  assert.equal(options.method, 'PUT')
  assert.match(path, /quote\/7\/accept\?expectedPriceFen=12345$/)
})
