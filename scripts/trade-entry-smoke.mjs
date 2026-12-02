import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mockCreatorApi } from './fixtures/creator-api.mjs'

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0 } })
await server.listen()
const browser = await chromium.launch({ headless: true })
const base = `http://127.0.0.1:${server.httpServer.address().port}/user`

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  await context.routeWebSocket(url => url.pathname === '/ws/notify', () => {})
  await mockCreatorApi(context)
  const inquiry = { inquiryId: 12, workId: 3, workTitle: '测试作品', status: 'deal', sellerId: 7, buyerId: 19 }
  const session = { sessionId: 33, sessionType: 'TRADE', businessName: inquiry.workTitle, inquiryId: inquiry.inquiryId, peerId: 19, peerName: '测试买方' }
  const demand = { demandId: 15, title: '测试任务', status: 'open' }
  const demandSession = { sessionId: 44, sessionType: 'DEMAND', businessName: demand.title, peerId: 21, peerName: '任务发布者' }
  const reply = (route, data) => route.fulfill({ json: { code: 200, data } })
  let creates = 0
  await context.route('**/dev-api/api/v1/trade/**', route => {
    const url = new URL(route.request().url())
    if (url.pathname.endsWith('/inquiry/list')) return reply(route, { total: 1, rows: [inquiry] })
    if (url.pathname.endsWith('/inquiry/chat/sessions')) {
      assert.equal(route.request().method(), 'POST')
      assert.equal(url.searchParams.get('inquiryId'), '12')
      creates++
      return reply(route, session)
    }
    if (url.pathname.endsWith('/inquiry/12')) return reply(route, inquiry)
    if (url.pathname.endsWith('/demand/15')) return reply(route, demand)
    if (url.pathname.endsWith('/demand/list')) return reply(route, { total: 1, rows: [{ ...demand, status: 'in_progress', acceptedCreatorId: 7 }] })
    if (url.pathname.endsWith('/demand/15/chat/session')) {
      assert.equal(route.request().method(), 'POST')
      return reply(route, demandSession)
    }
    return reply(route, { total: 0, rows: [] })
  })
  // 新会话能先读到详情，列表的首个响应还没有这条记录。
  let lists = 0
  await context.route('**/dev-api/api/v1/users/me/chat/sessions?sessionType=TRADE', route => {
    const rows = ++lists === 1 ? [] : [session]
    return reply(route, { total: rows.length, rows })
  })
  await context.route('**/dev-api/api/v1/users/me/chat/sessions/33', route => reply(route, session))
  await context.route('**/dev-api/api/v1/users/me/chat/sessions/33/messages', route => reply(route, { rows: [
    { messageId: 1, senderId: 19, senderName: '测试买方', content: '这是对应询盘的交易会话。' }
  ] }))
  await context.route('**/dev-api/api/v1/users/me/chat/sessions?sessionType=DEMAND', route => reply(route, { rows: [demandSession] }))
  await context.route('**/dev-api/api/v1/users/me/chat/sessions/44', route => reply(route, demandSession))
  await context.route('**/dev-api/api/v1/users/me/chat/sessions/44/messages', route => reply(route, { rows: [
    { messageId: 2, senderId: 21, senderName: '任务发布者', content: '这是对应任务的会话。' }
  ] }))
  await context.addInitScript(() => localStorage.setItem('PcUser-Token', 'browser-test-only'))
  const page = await context.newPage()
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))

  const inquiryUrl = `${base}/works?module=orders&tab=inquiry`
  await page.goto(inquiryUrl)
  const visited = []
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) visited.push(frame.url()) })
  const drawer = page.getByRole('dialog', { name: '交易会话', exact: true })
  async function checkSession(buttonLabel) {
    await page.getByRole('button', { name: buttonLabel, exact: true }).click()
    await drawer.waitFor()
    assert.equal(page.url(), inquiryUrl)
    await drawer.getByText('这是对应询盘的交易会话。', { exact: true }).waitFor()
    assert.equal(await drawer.getByRole('button', { name: /测试作品/ }).getAttribute('aria-pressed'), 'true')
    await drawer.press('Escape')
    await drawer.waitFor({ state: 'hidden' })
    assert.equal(await page.getByRole('tab', { name: '询盘', exact: true }).getAttribute('aria-selected'), 'true')
  }
  await checkSession('创建交易会话')
  await checkSession('进入交易会话')
  assert.equal(creates, 1)
  assert.deepEqual(visited.filter(url => url !== inquiryUrl), [])

  for (const module of ['inbox', 'orders']) {
    await page.goto(`${base}/works?module=${module}&tab=session&sessionId=33`)
    await page.waitForURL(`${base}/works`)
    await drawer.getByText('这是对应询盘的交易会话。', { exact: true }).waitFor()
  }
  const taskDrawer = page.getByRole('dialog', { name: '任务会话', exact: true })
  for (const path of ['/demand/15', '/demand/mine']) {
    await page.goto(`${base}${path}`)
    await page.getByRole('button', { name: '联系平台', exact: true }).click()
    await taskDrawer.getByText('这是对应任务的会话。', { exact: true }).waitFor()
    assert.equal(page.url(), `${base}${path}`)
  }
  await page.goto(`${base}/works?module=inbox&tab=session&sessionId=44`)
  await page.waitForURL(`${base}/works`)
  await taskDrawer.getByText('这是对应任务的会话。', { exact: true }).waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS 交易和任务会话留在原页，旧链接打开对应抽屉')
} finally {
  await browser.close()
  await server.close()
}
