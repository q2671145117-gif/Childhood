// node tests/ribbon.mjs [chromium|firefox|webkit] · local demonstration prints only
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.argv[2] || 'chromium'
const type = { chromium, firefox, webkit }[engine]
const cacheDir = await mkdtemp(join(tmpdir(), 'ribbon-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
  plugins: [
    {
      name: 'count-ribbon-frames',
      enforce: 'pre',
      transform(source, id) {
        // A stopped transform alone cannot tell whether both loops are still polling.
        if (id.split('?')[0].endsWith('/src/PhotoRibbon.tsx'))
          return (
            source +
            `
            window.ribbonFrames = 0
            const requestAnimationFrame = f => window.requestAnimationFrame(time => {
              window.ribbonFrames++
              f(time)
            })
          `
          )
      },
    },
  ],
})

async function check(browser, phone) {
  const url = app.resolvedUrls.local[0]
  const page = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    reducedMotion: 'no-preference',
    isMobile: phone,
    hasTouch: phone,
  })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', (r) => (r.request().url().startsWith(url) ? r.continue() : r.abort()))
  const upper = page.locator('.ribbon-strip').first()
  const center = () =>
    page
      .locator('.ribbon-window')
      .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  const expectMotion = async (action, up, down) => {
    const { frames, direction } = await page.evaluate(async () => {
      const belts = [...document.querySelectorAll('.ribbon-belt')]
      const position = () => belts.map((el) => new DOMMatrix(el.style.transform).m41)
      const frame = () => new Promise(requestAnimationFrame)
      // Let React and IntersectionObserver settle before counting actual display frames.
      for (let i = 0; i < 4; i++) await frame()
      const before = position()
      const start = window.ribbonFrames
      for (let i = 0; i < 8; i++) await frame()
      return {
        frames: window.ribbonFrames - start,
        direction: position().map((x, i) => Math.sign(x - before[i])),
      }
    })
    assert.equal(frames, (Number(up) + Number(down)) * 8, action)
    assert.deepEqual(direction, [up ? -1 : 0, down ? 1 : 0], action)
  }
  await page.goto(url)
  await page.locator('.hero').waitFor()
  await center()
  await page.locator('.ribbon[data-phase=ready]').waitFor()
  await expectMotion('uncovered', true, true)
  const { x, y } = await upper.evaluate((row) => {
    const boxes = Array.from(row.querySelectorAll('button'), (el) => el.getBoundingClientRect())
    const box = boxes.find((b) => b.left + b.width / 2 > 20 && b.left + b.width / 2 < innerWidth - 20)
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  })
  if (phone) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await page.locator('dialog.pv[open]').waitFor()
  await page.mouse.move(0, 0)
  await expectMotion('viewer', false, false)
  await page.goBack()
  await page.locator('dialog[open]').waitFor({ state: 'detached' })
  await expectMotion('back from viewer', true, true)

  const menu = page.locator('.top.expanded, .top [data-open]')
  if (phone) await page.locator('.top .toggle').tap()
  else await page.locator('.chapter-link[aria-expanded]').first().hover()
  await menu.first().waitFor()
  await expectMotion('open menu', false, false)
  await page.keyboard.press('Escape')
  await menu.first().waitFor({ state: 'detached' })
  await page.mouse.move(0, 0)
  await expectMotion('closed menu', true, true)
  if (phone) {
    const session = await page.context().newCDPSession(page)
    const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
    await send('touchStart', [{ x: 245, y }])
    await send('touchMove', [{ x: 150, y }])
    await page.locator('.ribbon-strip[data-dragging]').waitFor()
    await expectMotion('holding touch', false, true)
    await send('touchEnd', [])
    await expectMotion('touch rest', false, true)
    await page.waitForTimeout(1150)
    await expectMotion('after touch rest', true, true)
  } else {
    await page.mouse.move(x, y)
    await page.waitForTimeout(320)
    await expectMotion('hover', false, true)
    await page.mouse.down()
    await page.mouse.move(x + 80, y, { steps: 4 })
    await expectMotion('drag', false, true)
    await page.mouse.up()
    await page.mouse.move(0, 0)
    await expectMotion('pointer left', true, true)
    await page.locator('.ribbon-head button').focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('ArrowRight')
    await upper.locator('[data-index="1"]:focus').waitFor()
    await expectMotion('keyboard selection', false, true)
    await page.evaluate(() => document.activeElement.blur())
    await expectMotion('blur', true, true)
  }
  await upper.evaluate((row) =>
    scrollBy({ top: row.getBoundingClientRect().bottom + 5, behavior: 'instant' }),
  )
  await expectMotion('only lower row visible', false, true)
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await expectMotion('out of view', false, false)
  await center()
  await expectMotion('in view', true, true)
  const hide = (hidden) =>
    page.evaluate((hidden) => {
      if (hidden) Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      else delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  await hide(true)
  await expectMotion('hidden tab', false, false)
  await hide(false)
  await expectMotion('visible tab', true, true)
  await page.locator('[aria-label="暂停长卷"]').click()
  await expectMotion('paused', false, false)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // The story above the ribbon changes height with the motion preference.
  await center()
  await expectMotion('paused with reduced motion', false, false)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await center()
  await expectMotion('manual pause persists', false, false)
  await page.locator('[aria-label="播放长卷"]').click()
  await expectMotion('play', true, true)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('[aria-label="播放长卷"]').waitFor()
  await center()
  await expectMotion('reduced motion', false, false)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.locator('[aria-label="暂停长卷"]').waitFor()
  await center()
  await expectMotion('motion restored', true, true)
  assert.deepEqual(errors, [])
  await page.close()
  console.log('Ribbon motion and idle callback counts passed', engine, phone ? 'phone' : 'desktop')
}

let browser
try {
  await app.listen()
  browser = await type.launch({
    executablePath:
      engine === 'chromium'
        ? process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
        : type.executablePath(),
  })
  await check(browser, false)
  if (engine === 'chromium') await check(browser, true)
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
