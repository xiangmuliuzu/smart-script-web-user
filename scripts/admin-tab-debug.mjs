import * as playwright from 'playwright'
const B = 'http://localhost:8080'
const r = await fetch(B + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'admin', password: 'admin123' }) })
const admin = (await r.json()).token
const browser = await playwright.chromium.launch({ headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
await context.addInitScript(t => localStorage.setItem('Admin-Token', t), admin)
const page = await context.newPage()
page.on('console', m => console.log('console:', m.type(), m.text().slice(0, 200)))
page.on('pageerror', e => console.log('pageerror:', e.message.slice(0, 300)))
await page.goto('http://localhost:3000/ai/operations')
await page.getByRole('tab', { name: '生视频模型' }).click()
await page.locator('.vm-head').waitFor({ timeout: 20000 }).catch(e => console.log('vm-head wait fail', e.message))
await page.waitForTimeout(2000)
const info = await page.evaluate(() => {
  const q = s => document.querySelectorAll(s).length
  return {
    tabPanes: [...document.querySelectorAll('.el-tab-pane')].map(p => p.getAttribute('id')).join(','),
    table: q('.el-table'), bodyWrapper: q('.el-table__body-wrapper'), bodyTable: q('table.el-table__body'),
    rowsA: q('.el-table__body-wrapper tbody tr'), rowsB: q('.el-table__body-wrapper > table > tbody > tr'),
    rowsC: q('.el-table__body-wrapper table.el-table__body > tbody > tr'),
    innerHTML: (document.querySelector('.el-table__body-wrapper')?.innerHTML || '').slice(0, 600),
    body: document.body.innerText.slice(0, 400)
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'docs/screenshots/admin-tab-debug.png', fullPage: true })
await browser.close()
