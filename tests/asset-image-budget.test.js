import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { CHARACTER_VIEWS, ITEM_VIEWS, generateCharacterViews, generateItemViews, isAssetGenBusy, genLockId } from '../src/utils/assetImage.js'

/*
 * 生图按张扣 50 积分，这几条守的是「一张就是一张额度」：
 * 三个视角三次调用、单个视角一次调用、中途失败保住已出图、同一对象不许并发。
 */
const GENERATE_PATH = '/api/v1/content/ai/generate-image'

globalThis.window = {
  listeners: {},
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn) },
  removeEventListener(name, fn) { this.listeners[name] = (this.listeners[name] || []).filter(item => item !== fn) },
  dispatchEvent() { return true }
}
globalThis.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail } }
const store = new Map()
globalThis.localStorage = { getItem: key => store.get(key) || null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) }
store.set('smart-script-user-token', 'test-token')

let sent = []
let respond = () => ({ ok: true, status: 200, json: async () => ({ code: 200, data: { url: '/p/ok.png' } }) })
globalThis.fetch = async (url, options) => {
  if (String(url).includes(GENERATE_PATH)) {
    const body = JSON.parse(options.body)
    sent.push(body)
    return respond(body)
  }
  return { ok: true, status: 200, json: async () => ({ code: 200, data: [] }) }
}

const character = { key: 'c1', name: '林九', appearance: '瘦高，黑色劲装' }
const item = { key: 'i1', name: '铜印', desc: '方形铜印' }
const urlsOf = views => Object.fromEntries(views.map((view, index) => [view.key, `/p/${view.key}-${index}.png`]))

function failOn(predicate, message) {
  respond = body => (predicate(body)
    ? { ok: true, status: 200, json: async () => ({ code: 503, message }) }
    : { ok: true, status: 200, json: async () => ({ code: 200, data: { url: '/p/ok.png' } }) })
}

const okRespond = () => ({ ok: true, status: 200, json: async () => ({ code: 200, data: { url: '/p/ok.png' } }) })
const tick = async () => { for (let i = 0; i < 12; i++) await Promise.resolve() }
const waitFor = async predicate => { for (let round = 0; round < 20 && !predicate(); round++) await tick() }


test('full three-view run bills exactly three images', async () => {
  sent = []
  const urls = await generateCharacterViews(character)
  assert.equal(sent.length, 3)
  assert.deepEqual(Object.keys(urls), ['front', 'side', 'back'])
  assert.ok(!sent[0].refs.length, '正面不带参考图')
  assert.equal(sent[1].refs.length, 1)
  assert.equal(sent[2].refs[0], sent[1].refs[0], '侧背共用同一张正面参考图')
})

test('单个视角重出只扣一张，且沿用已入库的正面图当参考', async () => {
  sent = []
  const existing = { ...urlsOf(CHARACTER_VIEWS), front: '/p/front-keep.png' }
  const urls = await generateCharacterViews({ ...character, threeViewUrls: existing }, { only: ['side'] })
  assert.equal(sent.length, 1, '只重出一个视角应当只打一次生图')
  assert.deepEqual(Object.keys(urls), ['side'])
  assert.deepEqual(sent[0].refs, ['/p/front-keep.png'])
  assert.match(sent[0].prompt, /机位与景别保持与参考图一致或更远/)
})

test('物品只重出主视图时不带参考图，其余两张不动', async () => {
  sent = []
  const urls = await generateItemViews({ ...item, threeViewUrls: urlsOf(ITEM_VIEWS) }, { only: ['front'] })
  assert.equal(sent.length, 1)
  assert.deepEqual(urls, { front: '/p/ok.png' })
  assert.ok(!sent[0].refs.length, '主视图是定稿基准，不引用旧图')
})

test('没有正面图时拒绝只重出其他视角，且不产生计费', async () => {
  sent = []
  await assert.rejects(() => generateItemViews(item, { only: ['back'] }), /还没有主视图/)
  assert.equal(sent.length, 0)
})

test('中途失败的已出图挂在 error.partialUrls 上，供调用方入库', async () => {
  sent = []
  failOn(() => sent.length === 3, '出图超时')
  const error = await generateCharacterViews(character).then(() => null, e => e)
  assert.ok(error, '第三张失败必须抛错')
  assert.equal(sent.length, 3, '失败后不再补打第四次')
  assert.deepEqual(Object.keys(error.partialUrls), ['front', 'side'], '前两张已经扣费，必须交出去')
  sent = []
  respond = () => ({ ok: true, status: 200, json: async () => ({ code: 200, data: { url: '/p/ok.png' } }) })
})

test('同一对象的三视图不许并发触发', async () => {
  sent = []
  const pending = []
  respond = () => ({ ok: true, status: 200, json: async () => new Promise(resolve => pending.push(() => resolve({ code: 200, data: { url: '/p/busy.png' } }))) })
  const first = generateCharacterViews(character)
  try {
    await waitFor(() => isAssetGenBusy(genLockId('character', 'c1')))
    const billed = sent.length
    const second = await generateCharacterViews(character).then(() => null, e => e)
    assert.match(second.message, /正在生成中/)
    assert.equal(sent.length, billed, '第二次被互斥挡下，不该再打生图接口')
  } finally {
    for (let round = 0; round < 8; round++) {
      await tick()
      pending.splice(0, pending.length).forEach(release => release())
    }
    await first.then(() => null, () => null)
  }
  assert.equal(isAssetGenBusy(genLockId('character', 'c1')), false, '完成后释放锁')
})

test('不同对象互不阻塞，各三张照常', async () => {
  sent = []
  respond = okRespond
  const itemTask = generateItemViews(item)
  await waitFor(() => isAssetGenBusy(genLockId('item', 'i1')))
  assert.equal(isAssetGenBusy(genLockId('character', 'c1')), false, '不同对象不该共用一把锁')
  await Promise.all([itemTask, generateCharacterViews(character)])
  assert.equal(sent.length, 6)
})

test('资料弹窗与工作台不再各持一份互斥，保存失败也不提示重新生成', async () => {
  const modal = await source('../src/components/blueprint/BlueprintDetailModal.vue')
  const workViews = await source('../src/views/works/studio/WorkViews.vue')
  const studio = await source('../src/views/works/studio/Studio.vue')
  assert.match(modal, /isAssetGenBusy/)
  assert.match(workViews, /isAssetGenBusy/)
  assert.doesNotMatch(workViews, /const itemGen = reactive/)
  assert.doesNotMatch(studio, /刷新后可能丢失，请重新生成/)
  assert.match(studio, /retryMediaSync/)
  assert.match(studio, /不会重复扣费/)
})

async function source(path) {
  return readFile(new URL(path, import.meta.url), 'utf8')
}
