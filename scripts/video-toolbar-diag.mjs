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
const user = (await call('/api/v1/auth/login', {
  method: 'POST',
  body: { username: '13900001234', password: 'Test123456', deviceId: 'pc-web', deviceName: 'diag' }
})).token

const browser = await playwright.chromium.launch({ headless: true })
for (const width of [1440, 1280, 1180, 1100, 1024, 960, 900, 820, 768, 600, 430]) {
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  await context.addInitScript(t => localStorage.setItem('PcUser-Token', t), user)
  const page = await context.newPage()
  await page.goto('http://127.0.0.1:3001/user/works?module=videos')
  await page.locator('.video-filter-form').waitFor({ timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(500)
  if (width === 1280 || width === 900) {
    await page.locator('.videos-page .filter-page-head').screenshot({ path: `docs/screenshots/videos-toolbar-${width}.png` })
  }
  const info = await page.evaluate(() => {
    const pick = (sel) => document.querySelector(sel)
    const box = (el) => el ? el.getBoundingClientRect() : null
    const fmt = (r) => r ? `${Math.round(r.left)}..${Math.round(r.right)} w=${Math.round(r.width)}` : 'none'
    const form = pick('.video-filter-form')
    const fields = pick('.head-actions .filter-fields')
    const clip = pick('.head-actions .filter-clip')
    const filters = pick('.head-actions .rights-filters')
    const reset = pick('.video-filter-form .video-filter-options .btn')
    const select = pick('.video-filter-form .video-filter-options select')
    const trigger = pick('.new-video-trigger')
    const rs = reset ? getComputedStyle(reset) : null
    return {
      form: fmt(box(form)), fields: fmt(box(fields)), clip: fmt(box(clip)),
      filters: fmt(box(filters)),
      filtersFlex: filters ? getComputedStyle(filters).flex : '',
      fieldsWidth: fields ? getComputedStyle(fields).width : '',
      select: fmt(box(select)), reset: fmt(box(reset)),
      resetScroll: reset ? `${reset.scrollWidth}/${reset.clientWidth}` : '',
      resetText: reset ? reset.innerText : '',
      trigger: fmt(box(trigger)),
      headActions: fmt(box(pick('.video-filter-form')?.closest('.head-actions'))),
      clipOverflow: clip ? getComputedStyle(clip).overflow : ''
    }
  })
  console.log(width, JSON.stringify(info))
  await context.close()
}
await browser.close()
