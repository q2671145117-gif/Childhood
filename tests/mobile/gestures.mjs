// node tests/mobile/gestures.mjs — fresh local demo, no account or remote requests.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const cache = mkdtempSync(join(tmpdir(), 'childhood-mobile-'))
const app = await createServer({
  mode: 'test',
  logLevel: 'error',
  configLoader: 'native',
  cacheDir: cache,
  server: { host: '127.0.0.1', port: 0, hmr: false, fs: { allow: [process.cwd(), cache] } },
  plugins: [
    {
      name: 'demo-bin',
      enforce: 'pre',
      transform(source, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts'))
          return (
            source +
            '\nseed.push(...seed.slice(0, 10).map((p, i) => ({ ...p, id: "bin-" + i, deleted: true, trashVersion: "demo-" + i })))'
          )
      },
    },
  ],
})
const sizes = [
  [320, 568],
  [390, 844],
  [430, 932],
  [568, 320],
  [844, 390],
  [915, 412],
]
let browser
try {
  await app.listen()
  const url = app.resolvedUrls.local[0]
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
    serviceWorkers: 'block',
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', (route) => {
    if (route.request().url().startsWith(url)) return route.continue()
    errors.push('Unexpected remote request')
    return route.abort()
  })
  page.setDefaultTimeout(9000)
  const get = (s) => page.locator(s).first()
  const button = (name) => page.getByRole('button', { name, exact: true })
  async function rotate(width, height) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(([w, h]) => innerWidth === w && innerHeight === h, [width, height])
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
  }
  // A bounding box can be inside the viewport but covered by a footer or another hit target.
  async function reachable(selector, minimum = 38) {
    const issues = await page.locator(selector).evaluateAll((items, min) => {
      if (!items.length) return ['missing']
      return items.flatMap((el) => {
        const r = el.getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return el.contains(hit) &&
          r.height >= min &&
          r.width >= 32 &&
          r.left >= 0 &&
          r.right <= innerWidth &&
          r.top >= 0 &&
          r.bottom <= innerHeight
          ? []
          : [el.getAttribute('aria-label') || el.textContent || el.className]
      })
    }, minimum)
    assert.deepEqual(issues, [], selector + ' at ' + page.viewportSize().width)
  }
  await page.goto(url + '#/')
  await get('.hero[data-phase="ready"]').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await get('.toggle').tap()
  for (const [w, h] of sizes) {
    await rotate(w, h)
    await get('.top.expanded nav').waitFor()
    assert(await get('main').evaluate((el) => el.inert))
    await reachable('.top nav .quick-links a')
    await reachable('.mobile-admin')
  }
  await get('.quick-links a[href="#/kids/colors"]').tap()
  await get('.picker').waitFor()
  assert(!(await get('main').evaluate((el) => el.inert)))
  await page.goBack()
  await get('.hero[data-phase="ready"]').waitFor()
  await get('.take-up').tap()
  await get('.negative-strip').waitFor()
  await page.keyboard.press('Escape')
  await get('.take-up:focus').waitFor()
  await get('.finder').tap()
  await button('照片信息').tap()
  await get('.pv-info').waitFor()
  for (const [w, h] of sizes) {
    await rotate(w, h)
    await reachable('.pv-prev, .pv-next')
    await reachable('.pv-bar > button:visible')
  }
  const id = await get('dialog.pv').getAttribute('data-print-id')
  await get('.pv-next').tap()
  await page.waitForFunction(
    (previous) => document.querySelector('dialog.pv')?.dataset.printId !== previous,
    id,
  )
  await page.goBack()
  await get('.pv').waitFor({ state: 'detached' })

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await rotate(320, 568)
  await get('.toggle').tap()
  await get('.mobile-admin').tap()
  await get('.adm-item img').waitFor()
  await reachable('.adm-top > button, .adm-top > a')
  await button('背景视频').tap()
  const picker = page.waitForEvent('filechooser')
  await button('选择背景视频').tap()
  await (await picker).setFiles('public/films/paper-plane.webm')
  await get('.film-studio .adm-primary:enabled').waitFor()
  assert(await get('.film-studio video').evaluate((v) => v.paused && v.muted))
  await button('静音试播').tap()
  await button('暂停预览').tap()
  await button('保存草稿').tap()
  await get('.film-studio input[type=checkbox]:enabled').waitFor()
  for (const [w, h] of sizes) {
    await rotate(w, h)
    await reachable('.film-frame, .film-modes button, .film-options input[type=range]')
    await reachable('.film-studio header button, .film-studio footer .adm-inline')
    assert(await button('发布背景').isDisabled())
  }
  await button('首页与展厅').tap()
  assert.equal(await button('首页与展厅').getAttribute('aria-pressed'), 'true')
  await button('关闭').tap()
  await get('.adm-tabs button:nth-child(2)').tap()
  await get('.adm-count input[type=checkbox]').tap()
  await get('.adm-bin-delete').tap()
  await get('.adm-danger input').waitFor()
  assert.equal(await page.locator('.adm-purge-list > div').count(), 10)
  for (const [w, h] of sizes) {
    await rotate(w, h)
    await reachable('.adm-danger, dialog footer .adm-btn')
    assert(await get('dialog .adm-purge').isDisabled())
    assert(await get('.adm-purge-list').evaluate((el) => el.scrollHeight > el.clientHeight))
  }
  await get('.adm-danger').tap()
  assert(await get('dialog .adm-purge').isEnabled())
  await button('取消').tap()
  assert.equal(await page.locator('.adm-grid .adm-item').count(), 10)
  assert.deepEqual(errors, [])
  console.log('Phone menu, full-size viewer, video draft and bin review passed at', sizes)
} finally {
  await browser?.close()
  await app.close()
  rmSync(cache, { recursive: true, force: true })
}
