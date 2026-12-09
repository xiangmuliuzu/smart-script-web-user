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

const browser = await playwright.chromium.launch({ headless: true })
try {
  // 管理端：AiOperations 里出现「生视频模型」tab，能列出全部 6 条（含已停用）
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    await context.addInitScript(t => localStorage.setItem('Admin-Token', t), admin)
    const page = await context.newPage()
    await page.goto('http://localhost:3000/ai/operations')
    await page.getByRole('tab', { name: '生视频模型' }).click()
    const head = page.locator('.vm-head')
    await head.waitFor({ timeout: 20000 })
    const pane = page.locator('#pane-visual-model')
    const rows = pane.locator('.el-table__body-wrapper tbody tr')
    await page.waitForFunction(() => document.querySelectorAll('#pane-visual-model .el-table__body-wrapper tbody tr').length >= 6, null, { timeout: 20000 })
    assert.equal(await rows.count(), 6, '应列出 6 条视频模型')
    assert.equal(await pane.locator('.el-table__body-wrapper tbody tr', { hasText: 'wan2.2-t2v-plus' }).count(), 1)
    assert.equal(await pane.locator('.el-table__body-wrapper tbody tr', { hasText: '停用' }).count(), 6, '6 条均为停用')
    await page.screenshot({ path: 'docs/screenshots/admin-video-models.png', fullPage: true })
    console.log('PASS 管理端「生视频模型」tab 列出 6 条并显示停用')

    // 停用 -> 启用 -> 再停用，证明启停可用且用户端随之出现/消失
    const row = pane.locator('.el-table__body-wrapper tbody tr', { hasText: 'wan2.2-t2v-plus' })
    await row.getByRole('button', { name: '启用' }).click()
    await page.waitForTimeout(800)
    let list = await call('/api/v1/content/videos/models', { token: user })
    assert.equal(list.data.length, 1, '启用后用户端应出现 1 个模型')
    assert.equal(list.data[0].modelKey, 'wan2.2-t2v-plus')
    await row.getByRole('button', { name: '停用' }).click()
    await page.waitForTimeout(800)
    list = await call('/api/v1/content/videos/models', { token: user })
    assert.equal(list.data.length, 0, '再次停用后用户端应为空')
    console.log('PASS 启用后用户端出现该模型，停用后立即消失')
    await context.close()
  }

  // 用户端：创建视频页不再显示任何生成模型选项
  {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    await context.addInitScript(t => localStorage.setItem('PcUser-Token', t), user)
    const page = await context.newPage()
    const settled = page.waitForResponse(r => r.url().includes('/videos/models'), { timeout: 20000 })
    await page.goto('http://127.0.0.1:3001/user/works/videos/create')
    await page.getByRole('button', { name: /自己创作/ }).click()
    await settled
    await page.waitForTimeout(500)
    assert.equal(await page.locator('.model-picks').count(), 0, '模型列表为空时不渲染选项')
    await page.screenshot({ path: 'docs/screenshots/user-video-create-no-models.png', fullPage: true })
    console.log('PASS 用户端创建视频页不再显示已删除模型')
    await context.close()
  }
} finally {
  await browser.close()
}
