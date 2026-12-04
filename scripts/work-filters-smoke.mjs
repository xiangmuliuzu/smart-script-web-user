import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mockCreatorApi } from './fixtures/creator-api.mjs'

const base = (process.env.PREVIEW_URL || 'http://127.0.0.1:3001/user').replace(/\/$/, '')
const apiPrefix = process.env.API_PREFIX || '/dev-api'
const browser = await chromium.launch({ headless: true })

try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const { works, blueprintJobs, calls } = await mockCreatorApi(context, apiPrefix)
  Object.assign(works[0], { lastEditedAt: '2026-11-29 23:59:59', summary: '列车谜案' })
  Object.assign(works[1], { lastEditedAt: '2026-11-27 09:00:00' })
  Object.assign(works[2], { lastEditedAt: '2026-11-30 00:00:00', summary: '电台谜案' })
  Object.assign(works[3], { lastEditedAt: '2026-12-02 12:00:00' })
  works.push({ workId: 5, title: '旧案重审', status: 'rejected', createTime: '2026-11-29 12:00:00', summary: '多年未解的谜案' })
  for (let id = 6; id <= 10; id++) works.push({ workId: id, title: `历史草稿 ${id}`, status: 'draft' })
  blueprintJobs.push(
    { blueprintSessionId: 'generating', title: '生成中的作品资料', status: 'generating', lastEditedAt: '2026-11-28 10:00:00' },
    { blueprintSessionId: 'failed', title: '生成失败的作品资料', status: 'failed', lastEditedAt: '2026-11-28 10:00:00' }
  )
  await context.addInitScript(() => localStorage.setItem('PcUser-Token', 'browser-test-only'))
  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  await page.clock.setFixedTime(new Date('2026-12-02T08:00:00+08:00'))
  await page.goto(base + '/works')

  const cards = page.locator('.work-page-content:not([inert]) .workitem')
  const pager = page.locator('.work-page-numbers')
  async function checkPagerPosition() {
    const [pagerBox, statsBox, firstCard] = await Promise.all([pager.boundingBox(), stats.boundingBox(), cards.first().boundingBox()])
    assert.ok(pagerBox && pagerBox.y + pagerBox.height <= page.viewportSize().height,
      `pagination is outside the initial viewport at ${page.viewportSize().width}px (${JSON.stringify({ pagerBox, statsBox })})`)
    assert.ok(statsBox && firstCard && pagerBox.y >= statsBox.y + statsBox.height && pagerBox.y + pagerBox.height <= firstCard.y,
      `pagination should be between script statistics and cards at ${page.viewportSize().width}px`)
    assert.equal(await page.evaluate(() => window.scrollY), 0)
  }
  const stats = page.getByRole('group', { name: '剧本统计' })
  const stat = label => stats.getByRole('button', { name: new RegExp(`^${label} `) })
  const count = async label => parseInt(await stat(label).locator('.n').innerText(), 10)
  await cards.first().waitFor()
  assert.equal(await cards.count(), 2)
  assert.equal(await count('全部剧本'), 2)
  assert.equal(await count('草稿'), 1)
  assert.equal(await count('待修改'), 0)
  const shelfRequests = () => calls.filter(call => call.path === '/api/v1/users/me/works')
  assert.deepEqual(shelfRequests().map(call => [call.query.pageNum, call.query.pageSize]), [['1', '9']])

  await page.getByRole('button', { name: '筛选 / 搜索' }).click()
  const status = page.getByRole('combobox', { name: '作品状态' })
  const recency = page.getByRole('combobox', { name: '最近编辑时间' })
  const keyword = page.getByRole('searchbox', { name: '搜索作品' })
  await recency.selectOption({ label: '全部时间' })
  await stats.getByRole('button', { name: '全部剧本 12 部', exact: true }).waitFor()
  assert.equal(await count('全部剧本'), 12)
  assert.equal(await stats.getByRole('button').count(), 5)
  assert.equal(await stat('生成中').count(), 0)
  assert.equal(await stat('生成失败').count(), 0)
  assert.deepEqual(await status.locator('option').evaluateAll(options => options.map(option => option.value)),
    ['', 'draft', 'reviewing', 'published', 'revision'])
  assert.equal(await cards.count(), 9)
  await cards.getByRole('heading', { name: '生成中的作品资料' }).waitFor()
  await cards.getByRole('heading', { name: '生成失败的作品资料' }).waitFor()
  await checkPagerPosition()
  await pager.locator('.btn-next').click()
  await cards.first().waitFor()
  assert.equal(await pager.locator('[aria-current="true"]').innerText(), '2')
  assert.equal(shelfRequests().at(-1).query.pageNum, '2')
  assert.equal(await cards.count(), 3)
  assert.equal(await count('全部剧本'), 12)

  await keyword.fill('谜案')
  await stat('全部剧本').filter({ hasText: '3 部' }).waitFor()
  assert.equal(await count('全部剧本'), 3)
  assert.equal(await pager.isVisible(), false)
  assert.equal(await count('待修改'), 2)
  await stat('待修改').click()
  await cards.first().waitFor()
  assert.equal(await status.inputValue(), 'revision')
  assert.deepEqual(await cards.getByRole('heading').allTextContents(), ['归途列车', '旧案重审'])
  assert.equal(await count('草稿'), 1)
  await recency.selectOption({ label: '近三天' })
  await page.getByText('没有找到符合当前筛选的作品', { exact: true }).waitFor()
  assert.equal(await count('待修改'), 0)
  await page.getByRole('button', { name: '重置', exact: true }).click()
  await cards.first().waitFor()
  assert.equal(await cards.count(), 2)
  assert.equal(await count('全部剧本'), 2)
  for (const [width, height] of [[1024, 768], [390, 640], [390, 480]]) {
    await page.setViewportSize({ width, height })
    await page.reload()
    await cards.first().waitFor()
    assert.equal(await pager.isVisible(), false)
    await page.getByRole('button', { name: '筛选 / 搜索' }).click()
    await recency.selectOption({ label: '全部时间' })
    await stat('全部剧本').filter({ hasText: '12 部' }).waitFor()
    await page.getByRole('button', { name: '筛选 / 搜索' }).click()
    await checkPagerPosition()
    const [scrollWidth, clientWidth] = await stats.evaluate(group => [group.scrollWidth, group.clientWidth])
    assert.ok(scrollWidth <= clientWidth, `stat buttons overflow at ${width}px (${scrollWidth} > ${clientWidth})`)
  }
  console.log('PASS script counts, status controls, keyword, recency, pagination, reset and responsive layout')
} finally {
  await browser.close()
}
