import assert from 'node:assert/strict'
import { mockCreatorApi } from './fixtures/creator-api.mjs'
import * as playwright from 'playwright'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'

const { chromium } = playwright
const base = (process.env.PREVIEW_URL || 'http://127.0.0.1:3001/user').replace(/\/$/, '')
const shots = fileURLToPath(new URL('../docs/screenshots/', import.meta.url))
await mkdir(shots, { recursive: true })

const avatar = fill => 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="${fill}"/></svg>`
)
const longStoryboard = [
  '镜1｜场景：旧城街口，雨夜。林晚撑一把黑伞站在霓虹灯下，积水映出招牌的冷光。',
  '镜2｜景别：特写。她低头看向掌心的旧怀表，银壳上的裂痕在路灯下泛白。',
  '镜3｜陈默从巷口走出，手里捏着那封折成四折、边角染血的信。',
  ...Array.from({ length: 18 }, (_, i) => `镜${i + 4}｜镜头缓慢推进，两人在雨中对峙，雨水顺着伞骨连成细线。`),
  '镜22｜收尾：怀表盖合上，画面切入全黑。（分镜结束）'
].join('\n')
const prompt = [
  '根据以下分镜生成一段连贯的电影感短剧视频，保持人物、场景与色调一致。',
  '章节：十二号车厢。',
  '出镜人物：林晚（主角）、陈默（反派）。',
  '重要道具：旧怀表：银壳，表盘有裂痕、染血的信：折成四折。',
  '分镜内容：' + longStoryboard
].join('')
const draft = {
  storyboardId: 101,
  chapterTitle: '十二号车厢',
  characterIds: [21, 22],
  characters: [
    { characterId: 21, name: '林晚', alias: '晚晚', roleType: '主角', avatarUrl: avatar('#3A5A78') },
    { characterId: 22, name: '陈默', roleType: '反派', avatarUrl: avatar('#7A3A3A') }
  ],
  props: [
    { label: '重要道具', lines: ['旧怀表：银壳，表盘有裂痕', '染血的信：折成四折'] },
    { label: '物品位置', lines: ['怀表在书房抽屉'] }
  ],
  prompt
}

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
await mockCreatorApi(context)
// 先注册业务接口，后注册的通配路由优先匹配；未命中的请求回落到 mockCreatorApi。
await context.route('**/dev-api/**', async route => {
  const url = new URL(route.request().url())
  const path = url.pathname.replace('/dev-api', '')
  const request = route.request()
  if (/\/content\/works\/\d+\/storyboards$/.test(path) && request.method() === 'GET') {
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 200, data: [{ storyboardId: 101, workId: 1, chapterId: 12, chapterNo: 3, chapterTitle: '十二号车厢', status: 'approved', wordCount: longStoryboard.length, content: longStoryboard }] }) })
  }
  if (/\/content\/works\/\d+\/characters$/.test(path)) {
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 200, data: draft.characters.map(({ characterId, name, alias, roleType, avatarUrl }) => ({ characterId, name, alias, roleType, avatarUrl })) }) })
  }
  if (path === '/api/v1/content/videos/models') {
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 200, data: [{ modelKey: 'wan2.2-t2v-plus', displayName: '万相 2.2 文生视频', isDefault: true, durationSeconds: 5 }] }) })
  }
  if (path === '/api/v1/content/videos/prompt-draft') {
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 200, data: draft }) })
  }
  if (path === '/api/v1/content/videos' && request.method() === 'POST') {
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 200, data: { video: { videoId: 88 } } }) })
  }
  return route.fallback()
})
await context.addInitScript(() => localStorage.setItem('PcUser-Token', 'browser-test-only'))

const page = await context.newPage()
const runtimeErrors = []
page.on('pageerror', error => runtimeErrors.push(error.message))
const checks = []
async function check(name, run) { await run(); checks.push(name); console.log('PASS ' + name) }

try {
  await page.goto(base + '/works/videos/create')
  await check('choose storyboard mode and work', async () => {
    await page.getByRole('button', { name: /从现有分镜创作/ }).click()
    await page.locator('.pick-card').filter({ hasText: '归途列车' }).click()
    await page.locator('.storyboard-pick').first().waitFor()
  })
  await check('confirm step shows avatars, props and the full storyboard prompt', async () => {
    await page.locator('.storyboard-pick').first().click()
    await page.getByRole('button', { name: '下一步：确认生成' }).click()
    await page.getByRole('heading', { name: '确认生成' }).waitFor()
    const textarea = page.getByLabel('生成提示词', { exact: true })
    const value = await textarea.inputValue()
    assert.ok(value.includes(longStoryboard), '分镜原文必须完整带入提示词')
    assert.ok(value.includes('（分镜结束）'), '提示词需要包含分镜结尾')
    assert.ok(value.includes('出镜人物：林晚（主角）、陈默（反派）。'))
    assert.ok(value.includes('重要道具：旧怀表：银壳，表盘有裂痕、染血的信：折成四折。'))

    const cards = page.locator('.cast-card')
    assert.equal(await cards.count(), 2)
    assert.match(await cards.first().innerText(), /林晚（晚晚）/)
    const img = cards.first().locator('img')
    assert.equal(await img.count(), 1)
    assert.match(await img.getAttribute('src'), /^data:image\/svg\+xml/)
    assert.equal(await img.evaluate(el => el.complete && el.naturalWidth > 0), true)

    const chips = page.locator('.prop-chip')
    assert.equal(await chips.count(), 3)
    assert.deepEqual(await chips.allInnerTexts(), ['旧怀表：银壳，表盘有裂痕', '染血的信：折成四折', '怀表在书房抽屉'])
    assert.match(await page.locator('.prop-group').nth(1).innerText(), /物品位置/)

    const hint = await page.locator('.confirm-row').filter({ has: textarea }).innerText()
    assert.match(hint, new RegExp(`${value.trim().length}/8000`))
    await page.screenshot({ path: shots + 'video-confirm-desktop.png', fullPage: true })
  })
  await check('mobile layout keeps cards and chips without overflow', async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    await page.screenshot({ path: shots + 'video-confirm-mobile.png', fullPage: true })
  })
  assert.deepEqual(runtimeErrors, [])
  console.log(`${checks.length} video confirm checks passed; no runtime errors.`)
} finally {
  await browser.close()
}
