// node tests/speed/paint.mjs — demo files only. Check work actually done,
// independently of the clock speed of the machine that runs the test.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const cacheDir = await mkdtemp(join(tmpdir(), 'paint-test-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
let browser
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
    const mobile = width === 390
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: 'no-preference',
    })
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) =>
      route.request().url().startsWith(url) ? route.continue() : route.abort(),
    )
    await page.addInitScript(() => {
      // The synthetic mask is the only detached 512-square canvas read by
      // the colour desk. A worker read never touches this prototype.
      window.maskReads = 0
      const read = CanvasRenderingContext2D.prototype.getImageData
      CanvasRenderingContext2D.prototype.getImageData = function (...args) {
        if (!this.canvas.isConnected && args[2] === 512 && args[3] === 512) window.maskReads++
        return read.apply(this, args)
      }
    })

    await page.goto(url + '#/')
    await page.locator('.hero[data-phase=ready]').waitFor()
    const loops = (selector, state) =>
      page.waitForFunction(
        ({ selector, state }) => {
          const animations = document
            .querySelector(selector)
            ?.getAnimations({ subtree: true })
            .filter((a) => a.effect.getTiming().iterations === Infinity)
          return animations?.length && animations.every((a) => a.playState === state)
        },
        { selector, state },
      )
    await loops('.story', 'paused')
    await page.locator('.story').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }))
    await loops('.story', 'running')
    await page.locator('.ribbon').evaluate((el) => el.scrollIntoView({ behavior: 'instant' }))
    await page.locator('.ribbon[data-phase=ready]').waitFor()
    await loops('.ribbon', 'running')
    await page
      .locator('.ribbon-shot')
      .first()
      .evaluate((button) => button.click())
    await page.locator('dialog[open]').waitFor()
    await loops('.ribbon', 'paused')
    await page.keyboard.press('Escape')
    await loops('.ribbon', 'running')

    const paint = async () => {
      await page.locator('.drop > canvas').waitFor()
      return page.locator('.drop > canvas, .paintbox canvas').evaluateAll(async (canvases) =>
        Promise.all(
          canvases.map(async (canvas) => {
            const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
            return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)))
          }),
        ),
      )
    }
    await page.goto(url + '#/kids/colors')
    const background = await paint()
    assert(background.length > 1)
    assert.equal(await page.evaluate(() => window.maskReads), 0)
    await page.addInitScript(() => {
      if (sessionStorage.useFallback === '1') window.OffscreenCanvas = undefined
    })
    await page.evaluate(() => (sessionStorage.useFallback = '1'))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.reload()
    assert.deepEqual(await paint(), background)
    assert.equal(await page.evaluate(() => window.maskReads), 1)
    // A stalled or memory-limited renderer must not freeze the picker.
    await page.addInitScript(() => {
      if (sessionStorage.useFallback === 'stalled') {
        window.Worker = class {
          postMessage() {}
          terminate() {
            window.paintStopped = true
          }
        }
      }
      if (sessionStorage.useFallback === 'limited') {
        const get = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (...args) {
          return this.width === 512 ? null : get.apply(this, args)
        }
      }
    })
    await page.evaluate(() => (sessionStorage.useFallback = 'stalled'))
    await page.reload()
    assert.deepEqual(await paint(), background)
    assert(await page.evaluate(() => window.paintStopped && window.maskReads === 1))
    await page.evaluate(() => (sessionStorage.useFallback = 'limited'))
    await page.reload()
    const samples = page.locator('.paintbox button')
    await samples.last().click()
    assert.equal(await samples.last().getAttribute('aria-pressed'), 'true')
    assert(
      await page.locator('.drop > canvas').evaluate((el) => el.style.background.includes('radial-gradient')),
    )
    // A browser may expose the Worker constructor and still reject it.
    // If canvas reads are also disabled, photos must remain browsable.
    await page.evaluate(() => sessionStorage.removeItem('useFallback'))
    await page.addInitScript(() => {
      window.workerRejected = 0
      window.Worker = class {
        constructor() {
          window.workerRejected++
          throw new DOMException('Disabled', 'SecurityError')
        }
      }
      CanvasRenderingContext2D.prototype.getImageData = function () {
        if (this.canvas.width === 512) window.washBlocked = true
        throw new DOMException('Disabled', 'SecurityError')
      }
    })
    await page.reload()
    await page.waitForFunction(() => window.washBlocked)
    assert((await page.evaluate(() => window.workerRejected)) > 0)
    await page.getByText('此图暂时无法取色，可换一张').waitFor()
    await page.goto(url + '#/kids')
    await page.locator('.line-print[aria-current]').waitFor()
    assert.deepEqual(errors, [])
    await page.close()
    console.log(width, 'covered decorations pause and resume, both watercolor paths match')
  }
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
