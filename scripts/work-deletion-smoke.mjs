import assert from 'node:assert/strict'
import * as playwright from 'playwright'
import { mockCreatorApi } from './fixtures/creator-api.mjs'

const base = (process.env.PREVIEW_URL || 'http://127.0.0.1:3101/user').replace(/\/$/, '')
const browser = await playwright.chromium.launch({ headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const state = await mockCreatorApi(context, process.env.API_PREFIX || '/prod-api')
  await context.addInitScript(() => localStorage.setItem('PcUser-Token', 'browser-test-only'))
  const deletionRequests = []
  let sendFails = true
  let blocked = false
  await context.route('**/api/v1/content/works/**', async route => {
    const request = route.request()
    const match = new URL(request.url()).pathname.match(/\/content\/works\/(\d+)(\/delete-code)?$/)
    if (!match || !['POST', 'DELETE'].includes(request.method())) return route.fallback()
    let result
    if (match[2]) {
      assert.equal(request.method(), 'POST')
      assert.equal(request.postData(), null)
      result = sendFails ? { code: 42901, message: '请稍后重新获取验证码' }
        : { code: 200, data: { sent: true, phoneMasked: '139****0001', cooldownSeconds: 60 } }
    } else {
      const body = request.postDataJSON()
      deletionRequests.push(body)
      if (body.code !== '123456') result = { code: 40001, message: 'sms code invalid' }
      else if (blocked) result = { code: 409, message: '作品存在订单，请使用下架功能' }
      else {
        state.works.splice(state.works.findIndex(work => work.workId === Number(match[1])), 1)
        result = { code: 200, data: { message: '删除成功' } }
      }
    }
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(result) })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  // 工作台编辑区右上角是作品删除入口：二次确认后进入验证码删除弹窗。
  const studioDelete = page.locator('.studio-toolbar').getByRole('button', { name: '删除作品', exact: true })
  const confirmBox = page.getByRole('dialog', { name: '删除作品', exact: true }).filter({ hasText: '删除作品后不可恢复' })
  const dialog = page.getByRole('dialog', { name: '删除作品', exact: true }).filter({ hasText: '验证码' })
  const code = dialog.getByRole('textbox', { name: '验证码', exact: true })
  // 工作台右上角入口 → 二次确认 → 验证码弹窗。
  async function openDeletion() {
    await studioDelete.click()
    await confirmBox.waitFor()
    await confirmBox.getByRole('button', { name: '删除', exact: true }).click()
    await code.waitFor()
  }
  await page.goto(base + '/works/3/studio?view=outline')
  await studioDelete.waitFor()
  await studioDelete.click()
  await confirmBox.waitFor()
  await confirmBox.getByRole('button', { name: '取消', exact: true }).click()
  await confirmBox.waitFor({ state: 'hidden' })
  assert.equal(await code.count(), 0)
  assert.equal(deletionRequests.length, 0)
  await openDeletion()
  await dialog.getByText('确定删除《第三次告白》吗？').waitFor()
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  assert.equal(deletionRequests.length, 0)
  await openDeletion()
  await dialog.getByRole('button', { name: '验证并删除', exact: true }).click()
  assert.equal(deletionRequests.length, 0)
  await dialog.getByRole('button', { name: '获取验证码', exact: true }).click()
  await dialog.getByRole('alert').filter({ hasText: '请稍后重新获取验证码' }).waitFor()
  sendFails = false
  await dialog.getByRole('button', { name: '获取验证码', exact: true }).click()
  await dialog.getByText('验证码已发送至 139****0001').waitFor()
  assert.equal(await dialog.getByRole('button', { name: /秒后重发/ }).isDisabled(), true)
  await code.fill('000000')
  await code.press('Enter')
  await dialog.getByRole('alert').filter({ hasText: '验证码错误' }).waitFor()
  blocked = true
  await code.fill('123456')
  await dialog.getByRole('button', { name: '验证并删除', exact: true }).click()
  await dialog.getByRole('alert').filter({ hasText: '作品存在订单' }).waitFor()
  blocked = false
  await dialog.getByRole('button', { name: '验证并删除', exact: true }).click()
  await page.waitForURL(base + '/works')
  assert.equal(state.works.some(work => work.workId === 3), false)
  assert.deepEqual(deletionRequests, [{ code: '000000' }, { code: '123456' }, { code: '123456' }])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(base + '/works/2/studio?view=outline')
  await openDeletion()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.equal(await dialog.getByRole('button', { name: '取消', exact: true }).isVisible(), true)
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  // 作品详情页顶栏同样保留删除入口（直达验证码弹窗，不再二次确认）。
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto(base + '/works/2')
  await page.locator('.detail-top').getByRole('button', { name: '删除作品', exact: true }).click()
  await code.waitFor()
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(base + '/works/2/studio?view=outline')
  await openDeletion()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.equal(await dialog.getByRole('button', { name: '取消', exact: true }).isVisible(), true)
  await dialog.getByRole('button', { name: '取消', exact: true }).click()
  assert.deepEqual(errors, [])
  console.log('PASS work deletion: studio entry cancel, confirm cancel, send retry, cooldown, invalid code, transaction guard, success, detail entry, mobile layout')
} finally {
  await browser.close()
}
