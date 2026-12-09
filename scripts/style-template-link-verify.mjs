import assert from 'node:assert/strict'
import * as playwright from 'playwright'

const B = 'http://localhost:8080'
async function call(path, { token, method = 'GET', body } = {}) {
  const r = await fetch(B + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
  return r.json()
}
const admin = (await call('/login', { method: 'POST', body: { username: 'admin', password: 'admin123' } })).token
const user = (await call('/api/v1/auth/login', {
  method: 'POST',
  body: { username: '13900001234', password: 'Test123456', deviceId: 'pc-web', deviceName: 'verify' }
})).token
const BASE = '/api/v1/admin/content/video-style'
const cleanup = async (name) => {
  for (const row of (await call(BASE + '/list', { token: admin })).data || []) {
    if (row.templateName === name) await call(BASE + '/' + row.templateId, { token: admin, method: 'DELETE' })
  }
}
await cleanup('联调模板甲')
await cleanup('联调模板乙')

const created = await call(BASE, {
  token: admin, method: 'POST',
  body: { templateName: '联调模板甲', summary: '接口联调', prompt: '联调模板甲风格：青绿冷调，薄雾。', status: '0', sort: 1 }
})
assert.equal(created.code, 200, JSON.stringify(created))

const browser = await playwright.chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
await context.addInitScript(t => localStorage.setItem('PcUser-Token', t), user)
const page = await context.newPage()
const openPromptMode = async ({ apiFails = false } = {}) => {
  const settled = apiFails
    ? page.waitForEvent('requestfailed', r => r.url().includes('style-templates'), { timeout: 20000 })
    : page.waitForResponse(r => r.url().includes('style-templates'), { timeout: 20000 })
  await page.goto('http://127.0.0.1:3001/user/works/videos/create')
  await page.getByRole('button', { name: /自己创作/ }).click()
  await page.locator('.style-pick').first().waitFor()
  await settled
  await page.waitForTimeout(300)
}
try {
  await openPromptMode()
  const styles = page.locator('.style-pick')
  assert.equal(await styles.count(), 7, 'admin template should appear')
  assert.match(await styles.first().innerText(), /联调模板甲/, 'sorted first by sort=1')
  await page.screenshot({ path: 'docs/screenshots/user-video-style-admin-template.png', fullPage: true })
  await styles.first().click()
  assert.ok((await page.getByLabel('创作提示词', { exact: true }).inputValue()).includes('联调模板甲风格'))
  console.log('PASS 管理端新增的模板出现在用户端并排第一')

  const row = (await call(BASE + '/list', { token: admin })).data.find(r => r.templateName === '联调模板甲')
  await call(BASE + '/' + row.templateId, {
    token: admin, method: 'PUT',
    body: { templateName: '联调模板乙', summary: '接口联调', prompt: '联调模板乙风格：暖黄逆光。', status: '0', sort: 1 }
  })
  await openPromptMode()
  assert.match(await page.locator('.style-pick').first().innerText(), /联调模板乙/)
  console.log('PASS 管理端改名后用户端同步刷新')

  // 接口不可用时回落内置模板：内置只有 6 套，不含联调模板
  await page.route('**/videos/style-templates', route => route.abort())
  await openPromptMode({ apiFails: true })
  assert.equal(await page.locator('.style-pick').count(), 6)
  assert.equal(await page.locator('.style-pick', { hasText: '联调模板乙' }).count(), 0)
  console.log('PASS 接口不可用时回落内置六套模板')
} finally {
  await browser.close()
  await cleanup('联调模板乙')
}
