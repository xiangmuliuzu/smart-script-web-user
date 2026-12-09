import assert from 'node:assert/strict'
import * as playwright from 'playwright'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'

const { chromium } = playwright
const shots = fileURLToPath(new URL('../docs/screenshots/', import.meta.url))
await mkdir(shots, { recursive: true })

const api = (path, options) => fetch('http://localhost:8080' + path, {
  ...options,
  headers: { 'Content-Type': 'application/json', ...(api.token ? { Authorization: 'Bearer ' + api.token } : {}) }
}).then(r => r.json())

const login = await (await fetch('http://localhost:8080/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ username: 'admin', password: 'admin123' })
})).json()
assert.ok(login.token, 'admin login failed')
api.token = login.token
// 清掉上次失败留下的同名模板，保证从 6 条内置数据开始
for (const row of (await api('/api/v1/admin/content/video-style/list')).data || []) {
  if (row.templateName === '浏览器验证模板') await api('/api/v1/admin/content/video-style/' + row.templateId, { method: 'DELETE' })
}

const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
await context.addInitScript(token => localStorage.setItem('Admin-Token', token), login.token)
const page = await context.newPage()
const visiblePane = () => page.locator('.el-tab-pane:has(> .style-head)')
const errors = []
page.on('pageerror', e => errors.push(e.message))
const checks = []
const check = async (name, run) => { await run(); checks.push(name); console.log('PASS ' + name) }

try {
  await check('AI 创作与福利 → 提示词配置 → 生视频风格模板', async () => {
    await page.goto('http://127.0.0.1:3000/')
    await page.getByText('AI 创作与福利', { exact: true }).click()
    await page.getByText('ai创作skill和模型配置', { exact: true }).click()
    await page.getByRole('tab', { name: '提示词配置' }).click()
    await page.getByRole('tab', { name: '生视频风格模板' }).click()
    await visiblePane().locator('.el-table__row').first().waitFor({ timeout: 20000 })
  })

  await check('列表展示六套内置模板', async () => {
    await visiblePane().getByText('电影写实', { exact: true }).waitFor()
    assert.equal(await visiblePane().locator('.el-table__row').count(), 6)
    for (const name of ['水墨国风', '日系动画', '3D 动画', '黑色电影', '纪实纪录']) {
      await visiblePane().getByText(name, { exact: true }).waitFor()
    }
    await page.screenshot({ path: shots + 'admin-video-style-list.png', fullPage: true })
  })

  await check('新增模板（提示词为自由文本域）', async () => {
    await page.getByRole('button', { name: /新增模板/ }).click()
    const dialog = page.locator('.el-dialog').last()
    await dialog.waitFor()
    const textarea = dialog.locator('textarea')
    assert.equal(await textarea.count(), 1)
    assert.equal(await textarea.getAttribute('maxlength'), '20000')
    await dialog.locator('input[maxlength="50"]').fill('浏览器验证模板')
    await dialog.locator('textarea').fill('浏览器验证模板风格：细腻颗粒感，暖色调。')
    await page.waitForTimeout(500)
    await page.screenshot({ path: shots + 'admin-video-style-dialog.png' })
    await dialog.getByRole('button', { name: '保存' }).click()
    await visiblePane().getByText('浏览器验证模板', { exact: true }).waitFor()
    assert.equal(await visiblePane().locator('.el-table__row').count(), 7)
  })

  await check('删除模板', async () => {
    const row = visiblePane().locator('.el-table__row', { hasText: '浏览器验证模板' })
    await row.first().getByRole('button', { name: '删除' }).click()
    const box = page.locator('.el-message-box')
    await box.locator('.el-message-box__btns .el-button--primary').click()
    await visiblePane().locator('.el-table__row', { hasText: '浏览器验证模板' }).first().waitFor({ state: 'detached' })
    assert.equal(await visiblePane().locator('.el-table__row').count(), 6)
  })

  await check('页面无运行时错误', async () => {
    assert.deepEqual(errors, [])
  })
  console.log('ALL PASS')
} catch (error) {
  await page.screenshot({ path: shots + 'admin-video-style-failure.png', fullPage: true })
  console.error('FAIL', error.message)
  console.error('url', page.url())
  console.error('errors', errors)
  process.exitCode = 1
} finally {
  await browser.close()
}
