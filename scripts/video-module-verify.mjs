import assert from 'node:assert/strict'
import * as playwright from 'playwright'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'

const { chromium } = playwright
const base = (process.env.PREVIEW_URL || 'http://127.0.0.1:3001/user').replace(/\/$/, '')
const shots = fileURLToPath(new URL('../docs/screenshots/', import.meta.url))
await mkdir(shots, { recursive: true })

const apiBase = 'http://localhost:8080/api/v1'
const login = await (await fetch(apiBase + '/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: '13900001234', password: 'Test123456', deviceId: 'pc-web', deviceName: 'verify' })
})).json()
assert.ok(login.token, 'login failed: ' + JSON.stringify(login))
const workId = process.env.WORK_ID || '208'

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
await context.addInitScript(token => localStorage.setItem('PcUser-Token', token), login.token)

const page = await context.newPage()
const runtimeErrors = []
const failedRequests = []
page.on('pageerror', error => runtimeErrors.push(error.message))
page.on('response', response => {
  if (response.status() >= 400) failedRequests.push(response.status() + ' ' + response.url())
})

const checks = []
async function check(name, run) {
  await run()
  checks.push(name)
  console.log('PASS ' + name)
}

try {
  await check('videos page renders and new-video menu stays below its trigger', async () => {
    await page.goto(base + '/works?module=videos')
    await page.locator('.new-video-trigger').first().waitFor()
    await page.screenshot({ path: shots + 'video-module-list.png', fullPage: true })
    const trigger = await page.locator('.new-video-trigger').first().boundingBox()
    await page.locator('.new-video-trigger').first().click()
    const menu = page.locator('.new-video-menu')
    await menu.waitFor()
    const box = await menu.boundingBox()
    assert.ok(box.y >= trigger.y + trigger.height, 'menu opened over the trigger row')
    assert.ok(box.x >= 0 && box.x + box.width <= 1440, 'menu overflows viewport horizontally')
    assert.equal(await menu.locator('.new-video-item').count(), 2)
    await page.screenshot({ path: shots + 'video-module-new-menu.png', fullPage: false })
  })

  await check('narrow viewport keeps the menu inside the viewport', async () => {
    await page.setViewportSize({ width: 900, height: 760 })
    await page.mouse.click(5, 5)
    await page.locator('.new-video-trigger').first().click()
    const box = await page.locator('.new-video-menu').boundingBox()
    assert.ok(box.x >= 0 && box.x + box.width <= 900, 'menu overflows narrow viewport')
    await page.screenshot({ path: shots + 'video-module-new-menu-narrow.png', fullPage: false })
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.mouse.click(5, 5)
  })

  await check('storyboard confirm shows style templates and character avatars', async () => {
    await page.goto(base + '/works/videos/create')
    await page.getByRole('button', { name: /从现有分镜创作/ }).click()
    await page.locator('.pick-card').filter({ hasText: '视频模板验收作品' }).click()
    await page.locator('.storyboard-pick').first().waitFor()
    await page.locator('.storyboard-pick').first().click()
    await page.getByRole('button', { name: '下一步：确认生成' }).click()
    await page.getByRole('heading', { name: '确认生成' }).waitFor()

    const styles = page.locator('.style-pick')
    assert.equal(await styles.count(), 6, 'six style templates expected')
    const prompt = page.getByLabel('生成提示词', { exact: true })
    const before = await prompt.inputValue()
    await styles.filter({ hasText: '水墨国风' }).click()
    const after = await prompt.inputValue()
    assert.ok(after.includes('水墨国风风格'), 'template prompt applied')
    assert.notEqual(before, after)
    await prompt.fill(after + ' 镜头再慢一点。')
    assert.ok((await prompt.inputValue()).endsWith('镜头再慢一点。'), 'prompt stays editable after applying template')

    const rows = page.locator('.cast-pick-row')
    assert.equal(await rows.count(), 3, 'three characters expected')
    for (let i = 0; i < 3; i++) {
      const img = rows.nth(i).locator('img')
      assert.equal(await img.count(), 1, 'character avatar image missing')
      const ok = await img.evaluate(el => el.complete && el.naturalWidth > 0)
      assert.equal(ok, true, 'character avatar failed to load: ' + (await img.getAttribute('src')))
    }
    assert.match(await rows.first().innerText(), /林砚/)
    await page.screenshot({ path: shots + 'video-module-confirm.png', fullPage: true })
  })

  await check('free prompt mode shows selectable style templates', async () => {
    await page.goto(base + '/works/videos/create')
    await page.getByRole('button', { name: /自己创作/ }).click()
    const styles = page.locator('.style-pick')
    await styles.first().waitFor()
    assert.equal(await styles.count(), 6, 'six style templates expected in prompt mode')
    const prompt = page.getByLabel('创作提示词', { exact: true })
    await styles.filter({ hasText: '纪实纪录' }).click()
    const value = await prompt.inputValue()
    assert.ok(value.includes('纪实纪录风格'), 'prompt template applied in prompt mode')
    await prompt.fill(value + ' 夜晚的街道。')
    assert.ok((await prompt.inputValue()).includes('夜晚的街道。'), 'prompt editable in prompt mode')
    await page.screenshot({ path: shots + 'video-module-prompt.png', fullPage: true })
  })

  const realFailures = failedRequests.filter(url => !/favicon|avatar-presets\/.*\/image/.test(url))
  assert.deepEqual(runtimeErrors, [], 'runtime errors: ' + runtimeErrors.join(' | '))
  assert.deepEqual(realFailures, [], 'failed requests: ' + realFailures.join(' | '))
  console.log(`${checks.length} video module checks passed; no runtime errors.`)
} finally {
  await browser.close()
}
