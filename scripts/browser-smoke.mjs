import assert from 'node:assert/strict'
import { mockCreatorApi } from './fixtures/creator-api.mjs'
import * as playwright from 'playwright'
import { fileURLToPath } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
// 优先使用项目安装的 Playwright，本工作区也可复用 shared/scripts 中已有版本。
const { chromium } = playwright
const base = (process.env.PREVIEW_URL || 'http://127.0.0.1:3001/user').replace(/\/$/, '')
const shots = fileURLToPath(new URL('../docs/screenshots/', import.meta.url))
await mkdir(shots, { recursive: true })
const browser = await chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const fixture = await mockCreatorApi(context)
fixture.user.realNameStatus = 'APPROVED'
await context.addInitScript(() => localStorage.setItem('PcUser-Token', 'browser-test-only'))
const page = await context.newPage()
const runtimeErrors = []
page.on('pageerror', error => runtimeErrors.push(error.message))
const checks = []
async function check(name, run) { await run(); checks.push(name); console.log('PASS ' + name) }
async function closeLayer() { await page.keyboard.press('Escape'); await page.waitForTimeout(300) }
async function screenshot(name) { await page.screenshot({ path: shots + name + '.png', fullPage: true }) }
async function noOverflow() { assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false) }
try {
  await page.goto(base + '/works')
  await page.getByRole('heading', { name: '剧本', exact: true }).waitFor()
  await check('authenticated workspace uses API data', async () => { assert.equal(await page.locator('.workitem').count(), 4); assert.equal(await page.evaluate(() => localStorage.getItem('PcUser-Token')), 'browser-test-only'); await noOverflow(); await screenshot('prototype-workspace-desktop') })
  await check('search and status filters', async () => { await page.getByRole('searchbox', { name: '搜索作品' }).fill('归途'); await page.locator('.workitem').filter({ hasText: '归途列车' }).waitFor(); assert.equal(await page.locator('.workitem').count(), 1); await page.getByRole('button', { name: '重置', exact: true }).click(); await page.getByRole('group', { name: '剧本统计' }).getByRole('button', { name: /^审核中 / }).click(); await page.locator('.workitem').filter({ hasText: '长夜将明' }).waitFor(); assert.equal(await page.locator('.workitem').count(), 1); await page.getByRole('button', { name: '重置', exact: true }).click() })
  await check('review lock and selected work detail', async () => { await page.locator('.workitem').filter({ hasText: '长夜将明' }).click(); await page.getByRole('heading', { name: '《长夜将明》', exact: true }).waitFor(); assert.equal(await page.getByRole('button', { name: '＋ 写新章节' }).isDisabled(), true); assert.equal(await page.getByRole('button', { name: '作品设置', exact: true }).isDisabled(), true); await page.getByRole('button', { name: '返回上一页' }).click(); await page.locator('.workitem').filter({ hasText: '归途列车' }).click(); await page.getByRole('heading', { name: '《归途列车》', exact: true }).waitFor(); await screenshot('prototype-detail-desktop') })
  await check('edit the selected chapter and persist its text in the studio', async () => {
    await page.locator('tr').filter({ hasText: '十二号车厢' }).getByRole('button', { name: /^(编辑|修改)$/ }).click()
    await page.waitForURL(base + '/works/1/studio?view=chapter&chapter=3&tab=text')
    const text = page.locator('.ql-editor')
    await text.waitFor()
    await text.fill('十二号车厢的修订正文')
    await page.getByRole('button', { name: '更多章节文本操作' }).click()
    const saved = page.waitForResponse(response => response.url().endsWith('/works/1/chapters/12') && response.request().method() === 'PUT')
    await page.getByRole('button', { name: '保存章节文本', exact: true }).click()
    await saved
    await page.reload()
    await page.locator('.ql-editor').getByText('十二号车厢的修订正文').waitFor()
    await page.getByRole('button', { name: '返回作品详情' }).click()
  })
  await check('new chapter is created before opening the studio', async () => {
    const previous = fixture.chapters[1].length
    await page.getByRole('button', { name: '＋ 写新章节' }).click()
    await page.waitForURL(base + '/works/1/studio?view=chapter&chapter=4&tab=text')
    await page.locator('.ql-editor').waitFor()
    assert.equal(fixture.chapters[1].length, previous + 1)
    assert.equal(fixture.chapters[1].at(-1).content, '')
    await page.getByRole('button', { name: '返回作品详情' }).click()
    await page.locator('tr').filter({ hasText: '第 4 章' }).waitFor()
  })
  await check('work settings save', async () => { await page.getByRole('button', { name: '作品设置', exact: true }).click(); const drawer = page.getByRole('dialog', { name: '作品设置', exact: true }); await drawer.getByLabel('简介', { exact: true }).fill('修订后的作品简介'); await drawer.getByRole('button', { name: '保存设置', exact: true }).click(); await page.getByText('修订后的作品简介', { exact: true }).waitFor() })
  await check('messages mark all read and platform chat', async () => {
    await page.getByRole('button', { name: '会话消息', exact: true }).click()
    const all = page.getByRole('button', { name: '全部标为已读', exact: true })
    await all.click()
    await page.locator('.messages-drawer button:disabled').filter({ hasText: '全部标为已读' }).waitFor()
    assert.ok(fixture.calls.some(call => call.path.endsWith('/messages/read-all') && call.method === 'PUT'))
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: '平台客服', exact: true }).click()
    await page.getByRole('textbox', { name: '输入消息', exact: true }).fill('已完成章节调整，请帮我确认。')
    await page.getByRole('button', { name: '发送', exact: true }).click()
    await page.locator('.conversation-bubble').filter({ hasText: '已完成章节调整，请帮我确认。' }).waitFor()
    await screenshot('prototype-messages-desktop')
    await page.getByRole('dialog', { name: '平台客服' }).getByRole('button', { name: '关闭' }).click()
  })
  await check('orders and contracts surface unavailable services', async () => {
    await page.goto(base + '/works?module=orders')
    for (const name of ['订单', '合同', '询盘']) {
      const tab = page.getByRole('tab', { name, exact: true })
      await tab.click()
      await page.locator('.orders-page').getByText(/未配置测试接口|暂未开放|加载失败|未找到|暂不可用|操作未完成/).first().waitFor()
    }
  })
  await check('rights settle and withdraw reuse finance APIs', async () => {
    await page.goto(base + '/works?module=finance')
    await page.getByText('总收益', { exact: true }).waitFor()
    await page.getByRole('tab', { name: '待结算', exact: true }).click()
    await page.getByText('归途列车', { exact: true }).waitFor()
    await page.getByRole('tab', { name: '收益明细', exact: true }).click()
    await page.getByText('订单收入', { exact: true }).waitFor()
    await page.getByRole('tab', { name: '提现', exact: true }).click()
    await page.getByText('可提现余额', { exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: '申请提现', exact: true }).count(), 1)
    assert.equal(await page.getByText(/版权与收益服务暂未开放/).count(), 0)
    await page.goto(base + '/works')
  })
  await check('account profile and feedback', async () => { await page.getByRole('button', { name: '账号菜单', exact: true }).click(); await page.getByRole('menuitem', { name: '个人资料', exact: true }).click(); const account = page.getByRole('dialog', { name: '账号', exact: true }); await account.getByRole('button', { name: '修改', exact: true }).first().click(); await account.getByLabel('个人简介', { exact: true }).fill('这是浏览器验证后的简介'); await account.getByRole('button', { name: '保存修改', exact: true }).click(); await page.getByRole('tab', { name: '意见反馈', exact: true }).click(); await account.getByLabel('描述你遇到的问题或建议', { exact: true }).fill('窄屏显示检查反馈'); await account.getByRole('button', { name: '提交反馈', exact: true }).click(); await account.getByText('窄屏显示检查反馈', { exact: true }).waitFor(); await screenshot('prototype-account-desktop'); await closeLayer() })
  async function startImport() {
    await page.goto(base + '/works')
    await page.getByRole('button', { name: '创作与上传' }).click()
    await page.getByRole('button', { name: /导入剧本/ }).click()
    return page.locator('.start-upload input[type=file]')
  }
  await check('TXT draft upload and work creation', async () => {
    const upload = await startImport()
    await upload.setInputFiles({ name: '浏览器新作品.txt', mimeType: 'text/plain', buffer: Buffer.from('原有正文不能丢失。') })
    await page.getByText(/已读取 .*字/).waitFor()
    await page.getByRole('button', { name: '导入并开始写作' }).click()
    await page.locator('.ql-editor').getByText('原有正文不能丢失。').waitFor()
  })
  await check('AI generation, insertion and record creation', async () => {
    await page.getByRole('button', { name: /打开 AI 创作/ }).click()
    const ai = page.getByLabel('AI 创作', { exact: true })
    await ai.getByLabel('写作要求').fill('电台主播与听众的双线叙事')
    await ai.getByRole('button', { name: /生成正文草稿/ }).click()
    await ai.getByRole('button', { name: '插入到正文' }).click()
    const content = await page.locator('.ql-editor').innerText()
    assert.match(content, /原有正文不能丢失/)
    assert.match(content, /第一集 · 深夜频率/)
    assert.ok(fixture.records.some(record => record.writeType === 'write'))
    await screenshot('prototype-create-desktop')
  })
  await check('DOCX native body import', async () => {
    // 真实 ZIP 结构，压缩方法 8；验证原生解压而非只验证 .docx 后缀。
    const { deflateRawSync } = await import('node:zlib')
    const name = Buffer.from('word/document.xml')
    const xml = Buffer.from('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>DOCX 验证正文</w:t></w:r></w:p></w:body></w:document>')
    const zipped = deflateRawSync(xml)
    const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(8, 8); local.writeUInt32LE(zipped.length, 18); local.writeUInt32LE(xml.length, 22); local.writeUInt16LE(name.length, 26)
    const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50); central.writeUInt16LE(8, 10); central.writeUInt32LE(zipped.length, 20); central.writeUInt32LE(xml.length, 24); central.writeUInt16LE(name.length, 28)
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(central.length + name.length, 12); end.writeUInt32LE(local.length + name.length + zipped.length, 16)
    const zip = Buffer.concat([local, name, zipped, central, name, end])
    await (await startImport()).setInputFiles({ name: '实际文档.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: zip })
    await page.getByText('实际文档.docx', { exact: true }).waitFor(); await page.getByText(/已读取 8 字/).waitFor()
  })
  await check('mobile layouts and no horizontal page overflow', async () => { await page.goto(base + '/works'); await page.setViewportSize({ width: 390, height: 844 }); await page.getByRole('heading', { name: '剧本', exact: true }).waitFor(); await noOverflow(); await screenshot('prototype-workspace-mobile'); await page.getByRole('searchbox', { name: '搜索作品' }).fill('归途'); await page.locator('.workitem').filter({ hasText: '归途列车' }).click(); await page.getByRole('heading', { name: '《归途列车》', exact: true }).waitFor(); await noOverflow(); await screenshot('prototype-detail-mobile'); await page.goto(base + '/works?module=copyright'); await page.getByRole('tab', { name: '电子证书', exact: true }).click(); await noOverflow(); await screenshot('prototype-rights-mobile') })
  const realContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const realPage = await realContext.newPage()
  realPage.on('pageerror', error => runtimeErrors.push(error.message))
  const realUser = { userId: 7, userType: '02', nickname: '真实接口测试用户', authorCapability: true }
  let workFailure = false
  let authFailure = false
  await realPage.route('**/dev-api/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/dev-api', '')
    let payload = { code: 200, data: null }
    if (path.endsWith('/captchaImage')) payload = { code: 200, captchaEnabled: false }
    else if (path.endsWith('/auth/login')) payload = { code: 200, token: 'browser-test-only', user: realUser }
    else if (path.endsWith('/auth/getInfo')) payload = authFailure ? { code: 401, msg: '会话已过期' } : { code: 200, user: realUser, roles: ['buyer'], permissions: [] }
    else if (path.endsWith('/users/me/works')) payload = workFailure ? { code: 503, message: '作品服务暂不可用' } : { code: 200, data: { total: 1, list: [{ workId: 17, title: '接口作品', status: 'draft', genreName: '都市情感', summary: '接口返回的真实字段', wordCount: 1200 }] } }
    else if (path.endsWith('/messages/unread-count')) payload.data = { total: 1 };
    else if (path.endsWith('/messages')) payload.data = { list: [{ messageId: 4, title: '接口通知', read: false, summary: '请查看审核结果', createdAt: '2026-10-14 09:00' }] }
    else if (path.endsWith('/real-name')) payload.data = { status: 'NOT_SUBMITTED' }
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(payload) })
  })
  await check('login has no demo entry and former demo paths cannot bypass authentication', async () => { for (const path of ['/login', '/preview', '/preview/create', '/preview/1']) { await realPage.goto(base + path); await realPage.getByRole('heading', { name: '登录创作者中心', exact: true }).waitFor(); assert.equal(await realPage.getByRole('link', { name: /查看.*预览/ }).count(), 0); assert.equal(await realPage.locator('.creation-workspace,.worklist').count(), 0); assert.equal(new URL(realPage.url()).pathname, new URL(base).pathname + '/login') } })
  await check('admin account cannot log in to the creator portal', async () => { realUser.userType = '00'; await realPage.goto(base + '/login'); await realPage.getByLabel('用户名 / 手机号 / 邮箱', { exact: true }).fill('buyer-test'); await realPage.getByLabel('密码', { exact: true }).fill('test-only-password'); await realPage.getByRole('button', { name: '登录', exact: true }).click(); await realPage.getByText('请使用普通用户账号登录，管理员请前往运维管理端', { exact: true }).waitFor(); assert.equal(await realPage.evaluate(() => localStorage.getItem('PcUser-Token')), null); assert.equal(new URL(realPage.url()).pathname, new URL(base).pathname + '/login'); realUser.userType = '02' })
  await check('normal login enters API workspace and restores on refresh', async () => { await realPage.goto(base + '/login'); await realPage.getByLabel('用户名 / 手机号 / 邮箱', { exact: true }).fill('test-only'); await realPage.getByLabel('密码', { exact: true }).fill('test-only-password'); await realPage.getByRole('button', { name: '登录', exact: true }).click(); await realPage.getByRole('heading', { name: '剧本', exact: true }).waitFor(); assert.equal(await realPage.getByRole('button', { name: '创作与上传' }).isDisabled(), true); await realPage.getByRole('heading', { name: '接口作品', exact: true }).waitFor(); await realPage.reload(); await realPage.getByRole('heading', { name: '接口作品', exact: true }).waitFor() })
  await check('business 503 retains token and retry recovers', async () => { workFailure = true; await realPage.reload(); await realPage.getByText(/作品服务暂不可用|服务暂时不可用/).first().waitFor(); assert.equal(await realPage.evaluate(() => localStorage.getItem('PcUser-Token')), 'browser-test-only'); workFailure = false; await realPage.getByRole('button', { name: '重新加载', exact: true }).click(); await realPage.getByRole('heading', { name: '接口作品', exact: true }).waitFor() })
  await check('wrong account type blocks restoration and clears token', async () => { realUser.userType = '00'; await realPage.reload(); await realPage.getByRole('heading', { name: '登录创作者中心', exact: true }).waitFor(); assert.equal(await realPage.locator('.worklist').count(), 0); assert.equal(await realPage.evaluate(() => localStorage.getItem('PcUser-Token')), null); realUser.userType = '02'; await realPage.getByLabel('用户名 / 手机号 / 邮箱', { exact: true }).fill('test-only'); await realPage.getByLabel('密码', { exact: true }).fill('test-only-password'); await realPage.getByRole('button', { name: '登录', exact: true }).click(); await realPage.getByRole('heading', { name: '接口作品', exact: true }).waitFor() })
  await check('user-facing orders do not call admin APIs', async () => {
    const adminRequests = []
    realPage.on('request', req => { if (req.url().includes('/api/v1/admin/')) adminRequests.push(req.url()) })
    await realPage.goto(base + '/works?module=orders')
    await realPage.getByRole('heading', { name: '订单', exact: true }).waitFor()
    assert.deepEqual(adminRequests, [])
  })
  await check('expired identity returns to login and clears only user token', async () => { await realPage.evaluate(() => localStorage.setItem('PcEnterprise-Token', 'other-portal')); authFailure = true; await realPage.reload(); await realPage.getByRole('heading', { name: '登录创作者中心', exact: true }).waitFor(); assert.equal(await realPage.evaluate(() => localStorage.getItem('PcUser-Token')), null); assert.equal(await realPage.evaluate(() => localStorage.getItem('PcEnterprise-Token')), 'other-portal'); await realPage.screenshot({ path: shots + 'prototype-login-desktop.png', fullPage: true }); await realPage.setViewportSize({ width: 390, height: 844 }); await realPage.screenshot({ path: shots + 'prototype-login-mobile.png', fullPage: true }) })
  assert.deepEqual(runtimeErrors, [])
  await writeFile(new URL('../docs/screenshots/browser-smoke-results.json', import.meta.url), JSON.stringify({ checks, runtimeErrors }, null, 2) + '\n')
  console.log(`${checks.length} browser checks passed; no runtime errors.`)
} finally { await browser.close() }
