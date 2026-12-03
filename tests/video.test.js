import test from 'node:test'
import assert from 'node:assert/strict'
import { portal } from '../src/portal.js'
import { listVideos, listVideoCollections, getVideoCollection, createVideo, submitVideoReview, syncVideo, publishVideo, offlineVideo } from '../src/api/creator.js'
import { videoStateOf, generationStateOf, formatDuration, ledgerLines, characterAppearances } from '../src/utils/video.js'

const storage = new Map([[portal.tokenKey, 'test-user-token']])
globalThis.localStorage = {
  getItem: key => storage.get(key) || null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key)
}

test('七种状态都有中文文案', () => {
  assert.equal(videoStateOf('draft').label, '草稿')
  assert.equal(videoStateOf('reviewing').label, '审核中')
  assert.equal(videoStateOf('approved').label, '审核通过')
  assert.equal(videoStateOf('revision').label, '待修改')
  assert.equal(videoStateOf('rejected').label, '待修改')
  assert.equal(videoStateOf('published').label, '已发布')
  assert.equal(videoStateOf('offline').label, '已下架')
})

test('未知状态回落到安全文案', () => { assert.equal(videoStateOf('weird').label, '状态待确认') })

test('卡片操作文案跟随状态', () => {
  assert.equal(videoStateOf('draft').action, '提交审核')
  assert.equal(videoStateOf('reviewing').action, '查看进度')
  assert.equal(videoStateOf('approved').action, '发布')
  assert.equal(videoStateOf('revision').action, '修改并重新提交')
  assert.equal(videoStateOf('rejected').action, '修改并重新提交')
  assert.equal(videoStateOf('published').action, '查看详情')
  assert.equal(videoStateOf('offline').action, '查看详情')
})

test('时长格式化', () => {
  assert.equal(formatDuration(0), '—')
  assert.equal(formatDuration(90), '1:30')
  assert.equal(formatDuration(3600), '1:00:00')
})

test('台账自由文本按行拆分并去空行', () => {
  assert.deepEqual(ledgerLines('青铜灯：照亮前路\n\n  玉佩：母亲遗物  \n'), ['青铜灯：照亮前路', '玉佩：母亲遗物'])
  assert.deepEqual(ledgerLines(''), [])
})

test('生成状态与审核状态彼此独立', () => {
  assert.equal(generationStateOf('submitting').label, '正在提交生成')
  assert.equal(generationStateOf('queued').label, '排队生成中')
  assert.equal(generationStateOf('running').label, '生成中')
  assert.equal(generationStateOf('succeeded').done, true)
  assert.equal(generationStateOf('failed').tone, 'bad')
  assert.equal(generationStateOf('weird').label, '等待生成')
})

test('人物出场次数按分镜正文统计，未出场保留为0', () => {
  const characters = [{ characterId: 1, name: '沈砚' }, { characterId: 2, name: '柳娘' }]
  const storyboards = [{ content: '沈砚推门而入，沈砚没有回头。' }, { content: '柳娘点灯。' }]
  const rows = characterAppearances(characters, storyboards)
  assert.equal(rows.find(r => r.name === '沈砚').count, 2)
  assert.equal(rows.find(r => r.name === '柳娘').count, 1)
  assert.equal(characterAppearances(characters, []).every(r => r.count === 0), true)
})

test('listVideos 只拼接非空的筛选参数', async () => {
  let called = null
  globalThis.fetch = async (url, options) => {
    called = { url, ...options }
    return { ok: true, status: 200, json: async () => ({ code: 200, data: [{ videoId: 1 }] }) }
  }
  const rows = await listVideos({ keyword: '长夜', status: '' })
  assert.equal(rows.length, 1)
  assert.equal(called.url, '/dev-api/api/v1/content/videos?keyword=' + encodeURIComponent('长夜'))
})

test('createVideo 以 POST 提交分镜、标题与简介', async () => {
  let called = null
  globalThis.fetch = async (url, options) => {
    called = { url, ...options }
    return { ok: true, status: 200, json: async () => ({ code: 200, data: { video: { videoId: 9 } } }) }
  }
  const created = await createVideo({ storyboardId: 31, title: '长夜', summary: '简介' })
  assert.equal(created.video.videoId, 9)
  assert.equal(called.url, '/dev-api/api/v1/content/videos')
  assert.equal(called.method, 'POST')
  assert.deepEqual(JSON.parse(called.body), { storyboardId: 31, title: '长夜', summary: '简介' })
})

test('视频合集按作品归集，列表与详情走合集接口', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, ...options })
    const data = url.includes('/video-collections/') ? { work: { workId: 84 }, videos: [], stats: {} } : [{ workId: 84, videoCount: 2 }]
    return { ok: true, status: 200, json: async () => ({ code: 200, data }) }
  }
  const rows = await listVideoCollections()
  assert.equal(rows.length, 1)
  const detail = await getVideoCollection(84)
  assert.equal(detail.work.workId, 84)
  assert.deepEqual(calls.map(call => call.url), [
    '/dev-api/api/v1/content/video-collections',
    '/dev-api/api/v1/content/video-collections/84'
  ])
})

test('视频状态流转走各自的动作接口', async () => {
  const calls = []
  globalThis.fetch = async (url, options) => {
    calls.push({ url, method: options.method })
    return { ok: true, status: 200, json: async () => ({ code: 200, data: null }) }
  }
  await submitVideoReview(9)
  await syncVideo(9)
  await publishVideo(9)
  await offlineVideo(9)
  assert.deepEqual(calls, [
    { url: '/dev-api/api/v1/content/videos/9/submit-review', method: 'POST' },
    { url: '/dev-api/api/v1/content/videos/9/sync', method: 'POST' },
    { url: '/dev-api/api/v1/content/videos/9/publish', method: 'POST' },
    { url: '/dev-api/api/v1/content/videos/9/offline', method: 'POST' }
  ])
})
