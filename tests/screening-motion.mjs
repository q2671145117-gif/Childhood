// node tests/screening-motion.mjs [--screenshots]
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const app = await createServer({
  mode: 'test',
  cacheDir: 'node_modules/.vite-screening',
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
let browser
const errors = []
try {
  await app.listen()
  const url = app.resolvedUrls.local[0]
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: width === 390,
      hasTouch: width === 390,
    })
    page.setDefaultTimeout(15000)
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/*', (r) => (r.request().url().startsWith(url) ? r.continue() : r.abort()))
    await page.goto(url + '#/screening')
    await page.locator('.screen-empty').waitFor()
    await page.evaluate(async () => {
      const { tray } = await import('/src/selection.ts')
      for (const id of ['h1', 'h2', 'p3', 'k8', 'p2', 'p7', 'k4', 'h5', 'p1', 'p4']) tray.toggle(id)
    })
    const photo = page.locator('.projected-slide[data-visible=true]')
    const lamp = page.locator('.lamp-switch')
    const timer = page.getByRole('combobox', { name: '每张放映时间' })
    const screen = page.locator('.screening')
    const button = (name) => page.getByRole('button', { name, exact: true })
    const shown = (id) => photo.locator('img[data-print-source="' + id + '"]').waitFor()
    const capture = async (name) => {
      if (process.argv.includes('--screenshots')) {
        await page.screenshot({
          path: '/tmp/screening-' + width + '-' + name + '.png',
          animations: 'disabled',
        })
      }
    }

    await shown('h1')
    await page.evaluate(() => document.fonts.ready)
    const original = await photo.boundingBox()
    await capture('lit')
    assert.equal(await timer.inputValue(), '6.5')
    await timer.press('End')
    assert.equal(await timer.inputValue(), '15')
    await shown('h1')
    await lamp.click()
    const ring = await page.locator('.lamp-time').elementHandle()
    assert.equal(await ring.evaluate((el) => el.style.animationDuration), '15s')
    await button('熄灯').click()
    await page.locator('.top').waitFor({ state: 'hidden' })
    await page.waitForFunction(() => !document.querySelector('.screen-window').getAnimations().length)
    const enlarged = await photo.boundingBox()
    assert(enlarged.width > original.width && enlarged.height > original.height)
    assert(Math.abs(enlarged.width / enlarged.height - original.width / original.height) < 0.001)
    assert.equal(await page.locator('.lamp-table').evaluate((el) => el.inert), true)
    assert.equal(await ring.evaluate((el) => el.isConnected), true, 'Dimming must keep the current countdown')
    await capture('dark')
    await timer.selectOption('3')
    assert.equal(await page.locator('.lamp-time').evaluate((el) => el.style.animationDuration), '3s')
    await shown('h2')
    await button('上一张选片').click()
    assert.equal(await lamp.getAttribute('aria-pressed'), 'false')
    await shown('h1')
    await button('下一张选片').click()
    await shown('h2')
    await page.locator('.screen-print').click()
    const viewer = page.locator('dialog.pv')
    await viewer.waitFor()
    assert.equal(await viewer.getAttribute('data-print-id'), 'h2')
    await page.keyboard.press('Escape')
    await viewer.waitFor({ state: 'detached' })
    assert.equal(await screen.getAttribute('data-dark'), 'true')
    await page.keyboard.press('Escape')
    await page.locator('.top').waitFor()
    assert.equal(await screen.getAttribute('data-dark'), 'false')
    assert.equal(await page.locator('.card-mount[aria-current]').getAttribute('data-slide'), '1')
    await page.locator('.screen-head button').click()
    await page.locator('.screen-head button').click()
    await shown('h2')
    assert.equal(await timer.inputValue(), '3')

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.keyboard.press('l')
    await button('开灯').waitFor()
    if (width === 390) await page.setViewportSize({ width: 568, height: 320 })
    await page.keyboard.press('ArrowRight')
    await shown('p3')
    assert.equal(await page.locator('.screen-window').evaluate((el) => el.getAnimations().length), 0)
    await capture('portrait-print')
    await page.evaluate(async () => {
      const { tray } = await import('/src/selection.ts')
      for (const id of tray.read()) if (id !== 'p3') tray.toggle(id)
    })
    assert.equal(await timer.count(), 0)
    await button('开灯').click()
    await shown('p3')
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('Screening tempo, lights, frame continuity, viewer return and reduced motion passed')
} finally {
  await browser?.close()
  await app.close()
}
