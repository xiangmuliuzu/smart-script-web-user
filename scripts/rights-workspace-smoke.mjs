import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mockCreatorApi } from './fixtures/creator-api.mjs'

const browser = await chromium.launch({ headless: true })
try {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport, reducedMotion: 'reduce' })
    await mockCreatorApi(context)
    const records = {
      '/api/v1/content/copyright/application/list': { applyId: 11, workId: 1, workName: '归途列车', applyNo: 'AP11', status: 'rejected', workCoverUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ/8AAAAASUVORK5CYII=' },
      '/api/v1/content/copyright/assets': { workId: 1, title: '归途列车', status: 'on_shelf' },
      '/api/v1/content/copyright/cert/list': { certId: 21, workId: 1, workName: '归途列车', certNo: 'CERT21', status: 'issued' },
      '/api/v1/trade/delivery/list': { deliveryId: 31, workId: 1, workTitle: '归途列车', deliveryNo: 'D31', sellerId: 7, status: 'pending_upload' },
      '/api/v1/trade/copyright/list': { fileId: 41, workId: 1, workTitle: '归途列车', fileName: '版权证书.pdf' }
    }
    const columns = viewport.width > 1180 ? 3 : viewport.width > 720 ? 2 : 1
    const pageSize = 3 * columns
    const recordCount = 11
    await context.route('**/dev-api/api/v1/**', async (route, request) => {
      const { pathname, searchParams } = new URL(request.url())
      const path = pathname.replace('/dev-api', '')
      const item = records[path]
      if (item) {
        const size = Number(searchParams.get('pageSize'))
        const pageNum = Number(searchParams.get('pageNum'))
        assert.equal(size, pageSize)
        const list = Array.from({ length: recordCount }, (_, index) => {
          if (!index) return item
          const title = `版权测试作品 ${index + 1}`
          const row = { ...item, workId: 100 + index, workTitle: title, workName: title, title }
          for (const id of ['applyId', 'certId', 'deliveryId', 'fileId']) {
            if (id in row) row[id] += index
          }
          return row
        })
        const keyword = searchParams.get('workName') || searchParams.get('keyword') || ''
        const matching = list.filter(row => (row.workName || row.workTitle || row.title).includes(keyword))
        return route.fulfill({ json: { code: 200, data: { total: matching.length, list: matching.slice((pageNum - 1) * size, pageNum * size) } } })
      }
      const detail = {
        '/api/v1/content/copyright/application/11': records['/api/v1/content/copyright/application/list'],
        '/api/v1/content/copyright/assets/1': records['/api/v1/content/copyright/assets'],
        '/api/v1/content/copyright/cert/21': records['/api/v1/content/copyright/cert/list'],
        '/api/v1/trade/delivery/31': records['/api/v1/trade/delivery/list']
      }[path]
      if (detail) return route.fulfill({ json: { code: 200, data: detail } })
      return route.fallback()
    })
    await context.addInitScript(() => localStorage.setItem('PcUser-Token', 'browser-test-only'))
    const page = await context.newPage()
    page.setDefaultTimeout(7000)
    await page.goto('http://127.0.0.1:3001/user/works')
    await page.getByRole('button', { name: '我的作品', exact: true }).waitFor()
    await page.getByRole('button', { name: '版权与收益', exact: true }).click()
    assert.equal(await page.getByRole('button', { name: '版权与收益', exact: true }).getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('.workitem').count(), 0)
    assert.equal(await page.getByRole('tab', { name: '版权申请', exact: true }).count(), 1)
    assert.equal(await page.getByRole('dialog', { name: '版权与收益' }).count(), 0)
    assert.equal(await page.getByRole('complementary', { name: '工作台' }).count(), 1)
    await page.getByRole('button', { name: '发起申请', exact: true }).click()
    const application = page.getByRole('dialog', { name: '发起版权申请', exact: true })
    await application.waitFor()
    const bodyBox = await application.locator('.el-dialog__body').boundingBox()
    const formBox = await application.locator('.apply-form').boundingBox()
    const dialogBox = await application.locator('.el-dialog').boundingBox()
    assert.ok(dialogBox.width <= 702 && dialogBox.width <= viewport.width * 0.95 + 2, JSON.stringify({ dialogBox, viewport }))
    assert.ok(bodyBox.width - formBox.width <= 60, JSON.stringify({ bodyBox, formBox }))
    assert.ok(Math.abs((formBox.x - bodyBox.x) - (bodyBox.x + bodyBox.width - formBox.x - formBox.width)) < 2)
    const paymentLabelOffset = await application.getByRole('button', { name: '去支付', exact: true }).evaluate(button => {
      const label = document.createRange()
      label.selectNodeContents(button)
      const bounds = label.getBoundingClientRect()
      const box = button.getBoundingClientRect()
      return bounds.left + bounds.width / 2 - (box.left + box.width / 2)
    })
    assert.ok(Math.abs(paymentLabelOffset) < 2, JSON.stringify({ viewport, paymentLabelOffset }))
    await application.locator('.el-dialog__headerbtn').click()
    const grid = page.locator('.rights-panel .work-page-content:not([inert]) .worklist')
    const cards = grid.locator('.copyright-card')
    const pagination = page.locator('.rights-panel .work-page-numbers')
    async function verifyPages(label, purchased = false) {
      await cards.nth(pageSize - 1).waitFor()
      assert.equal(await cards.count(), pageSize)
      const tracks = await grid.evaluate(el => {
        const style = getComputedStyle(el)
        return [style.gridTemplateColumns.split(' ').length, style.gridTemplateRows.split(' ').length]
      })
      assert.deepEqual(tracks, [columns, 3])
      const firstGap = await page.evaluate(() => document.querySelector('.work-page-numbers').getBoundingClientRect().top - document.querySelector('.work-page-stage').getBoundingClientRect().bottom)
      assert.ok(firstGap >= 12)
      const firstHeight = (await grid.boundingBox()).height
      await page.getByRole('button', { name: '下一页' + label, exact: true }).click()
      await cards.first().getByRole('heading', { name: purchased ? `《版权测试作品 ${pageSize + 1}》` : `版权测试作品 ${pageSize + 1}`, exact: true }).waitFor()
      if (Math.ceil(recordCount / pageSize) > 2) await pagination.locator('.el-pager .number').last().click()
      await cards.getByRole('heading', { name: purchased ? '《版权测试作品 11》' : '版权测试作品 11', exact: true }).waitFor()
      assert.equal(await cards.count(), recordCount % pageSize)
      assert.equal((await grid.boundingBox()).height, firstHeight)
      await pagination.locator('.el-pager .number').first().click()
      await cards.first().getByRole('heading', { name: purchased ? '《归途列车》' : '归途列车', exact: true }).waitFor()
    }
    for (const [tab, action, open, detail] of [['版权申请', '重新提交', '查看申请', '申请详情'], ['版权资产', '授权历史', '详情', '版权资产详情'], ['电子证书', '下载证书', '查看证书', '电子证书详情'], ['版权交割', '去交割', '去交割', '交割详情']]) {
      await page.getByRole('tab', { name: tab, exact: true }).click()
      await verifyPages(tab)
      const card = cards.first()
      await card.waitFor()
      assert.equal(await card.getByRole('heading', { name: '归途列车', exact: true }).count(), 1)
      const [cover, cardBox] = await card.evaluate(el => [el.querySelector('.cover').getBoundingClientRect().toJSON(), el.getBoundingClientRect().toJSON()])
      assert.ok(cover.top > cardBox.top && cover.left > cardBox.left && cover.bottom < cardBox.bottom, JSON.stringify({ tab, viewport, cover, cardBox }))
      assert.ok(Math.abs(cover.width / cover.height - 3 / 4) < 0.02)
      if (tab === '版权申请') {
        assert.equal(await card.locator('.cover img').evaluate(el => getComputedStyle(el).objectFit), 'cover')
        assert.equal(await card.locator('p').filter({ hasText: '申请编号' }).count(), 1)
        assert.equal(await card.locator('p').filter({ hasText: '提交时间' }).count(), 1)
      }
      const trigger = card.getByRole('button', { name: '归途列车的操作' })
      await trigger.click()
      const menu = page.locator('.copyright-actions-popover:visible')
      await menu.waitFor()
      assert.equal(await menu.getByRole('button', { name: action, exact: true }).count(), 1)
      assert.equal(await menu.getByRole('button', { name: open, exact: true }).evaluate(el => getComputedStyle(el).borderTopWidth), '0px')
      const triggerBox = await trigger.boundingBox(), menuBox = await menu.boundingBox()
      assert.ok(Math.abs(menuBox.y - (triggerBox.y + triggerBox.height)) < 30 || Math.abs(menuBox.y + menuBox.height - triggerBox.y) < 30)
      assert.ok(menuBox.x < triggerBox.x + triggerBox.width && menuBox.x + menuBox.width > triggerBox.x)
      await menu.getByRole('button', { name: open, exact: true }).click()
      const details = page.getByRole('dialog', { name: detail, exact: true })
      await details.waitFor()
      await details.getByRole('heading', { name: '归途列车', exact: true }).waitFor()
      if (tab === '版权交割') {
        const style = await details.evaluate(el => {
          const dialog = el.querySelector('.delivery-detail-dialog') || el
          const header = getComputedStyle(dialog.querySelector('.el-dialog__header'))
          const rows = getComputedStyle(dialog.querySelector('.detail-rows'))
          const surface = getComputedStyle(dialog)
          return { background: surface.backgroundImage, radius: parseFloat(surface.borderTopLeftRadius), headerBorder: header.borderBottomWidth, columns: rows.gridTemplateColumns.split(' ').length }
        })
        assert.ok(style.background.startsWith('linear-gradient(') && style.radius >= 12)
        assert.equal(style.headerBorder, '0px')
        assert.equal(style.columns, viewport.width > 620 ? 2 : 1)
        assert.ok(await details.getByRole('button', { name: '提交交割材料' }).isVisible())
      }
      await details.locator('.el-dialog__headerbtn').click()
    }
    await page.getByRole('tab', { name: '电子证书', exact: true }).click()
    await page.getByRole('tab', { name: '购买获得', exact: true }).click()
    await verifyPages('电子证书', true)

    for (const tab of ['版权资产', '结算', '提现']) {
      await page.getByRole('tab', { name: tab, exact: true }).click()
      const filter = page.locator('.rights-header .rights-filters')
      const content = page.locator('.rights-panel > .panel-content')
      const contentY = (await content.boundingBox()).y
      await filter.locator('summary').click()
      await filter.locator('.filter-fields select').first().waitFor()
      assert.equal((await content.boundingBox()).y, contentY)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      if (tab === '版权资产') {
        assert.equal(await content.getByRole('heading', { name: tab, exact: true }).count(), 0)
        await page.getByRole('button', { name: '下一页版权资产', exact: true }).click()
        await cards.first().getByRole('heading', { name: `版权测试作品 ${pageSize + 1}`, exact: true }).waitFor()
        await filter.getByRole('searchbox').fill('归途列车')
        await filter.getByRole('button', { name: '查询', exact: true }).click()
        await cards.first().getByRole('heading', { name: '归途列车', exact: true }).waitFor()
        assert.equal(await cards.count(), 1)
        assert.equal(await pagination.locator('.el-pager .number.is-active').innerText(), '1')
      }
    }
    await page.getByRole('button', { name: '我的作品', exact: true }).click()
    await page.getByRole('button', { name: '查看全部时间', exact: true }).click()
    assert.equal(await page.locator('.worklist:not([inert] *) .workitem').count(), Math.min(5, pageSize))
    await context.close()
  }
  console.log('工作台版权与作品切换检查通过')
} finally {
  await browser.close()
}
