// Slide changes respect timing, network preferences and failed requests.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const cacheDir = await mkdtemp(join(tmpdir(), 'lamp-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
async function check(browser, width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: width < 800 && engine !== 'firefox',
    hasTouch: width < 800,
    reducedMotion: width < 800 ? 'reduce' : 'no-preference',
    serviceWorkers: 'block',
  })
  const root = app.resolvedUrls.local[0]
  const l = (s) => page.locator(s)
  const errors = []
  const reads = new Map()
  let online = false
  const first = Promise.withResolvers()
  const last = Promise.withResolvers()
  const picture = (id) => l('.projected-slide[data-visible=true] img[data-print-source="' + id + '"]')
  const lit = async (id) => picture(id).waitFor()
  const play = l('.lamp-switch')
  const running = async () => play.getAttribute('aria-pressed')
  const details = (id) => reads.get(id + '.webp') ?? 0
  const shoot = async (name) => {
    if (process.env.CHECK_ART)
      await page.screenshot({
        path: join(process.env.CHECK_ART, 'lamp-' + engine + '-' + width + '-' + name + '.jpg'),
        quality: 94,
      })
  }
  page.setDefaultTimeout(13000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const url = route.request().url()
    if (!url.startsWith(root)) {
      errors.push('external request')
      return route.abort()
    }
    if (url.includes('/photos/')) {
      const name = url.split('/').at(-1)
      reads.set(name, (reads.get(name) ?? 0) + 1)
      if (name === 'h1.webp') await first.promise
      if (name === 'h3.webp') await last.promise
      if (/^k2(-t)?\.webp$/.test(name) && !online) return route.abort()
    }
    return route.continue()
  })
  const hold = async (id) => {
    await page.waitForFunction(
      (id) =>
        [...document.querySelectorAll('.projected-slide img')].some(
          (im) =>
            (im.src.endsWith('/' + id + '.webp') || im.src.endsWith('/' + id + '-t.webp')) && im.complete,
        ),
      id,
    )
    assert.equal(await running(), 'true')
  }
  try {
    await page.goto(root + '#/screening')
    await l('.bill').waitFor()
    await page.evaluate(async () => {
      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: { effectiveType: '4g', downlink: 8, rtt: 70, saveData: false },
      })
      const { tray } = await import('/src/selection.ts')
      for (const id of ['h1', 'p4', 'k2', 'h3']) tray.toggle(id)
    })
    await l('.screen-proof img[data-ready]').waitFor()
    await l('.lamp-options select').selectOption('3')
    assert.equal(await l('.projected-slide[data-visible=true]').count(), 0)
    await page.waitForTimeout(550)
    await shoot('proof')
    const bounds = await l('.screen-preparing').boundingBox()
    const caption = await l('.slide-note strong').boundingBox()
    assert(caption.width > 10 && bounds.x > caption.x + caption.width && bounds.x + bounds.width <= width)
    assert.equal(details('h1'), 1)
    assert.equal(reads.get('h1-t.webp'), 1)
    assert.equal(details('p4'), 0)
    first.resolve()
    await lit('h1')
    await l('.screen-proof').waitFor({ state: 'detached' })
    const beam = await l('.wall-beam').evaluate((el) => parseFloat(el.style.getPropertyValue('--d')))
    assert(beam > 20)
    await play.click()
    await hold('p4')
    assert.equal(await picture('h1').count(), 1)
    assert.equal(await l('.screen-preparing').count(), 0)
    await play.click()
    assert.equal(await running(), 'false')
    await page.waitForTimeout(1640)
    assert.equal(await picture('h1').count(), 1)
    assert.equal(details('k2'), 0)
    await play.click()
    await lit('p4')
    assert.equal(details('p4'), 1)
    await hold('k2')
    assert.equal(await picture('p4').count(), 1)
    assert.equal(await l('.lamp-fault').count(), 0)
    await l('.lamp-fault').waitFor()
    assert.equal(await picture('p4').count(), 1)
    assert.equal(await running(), 'false')
    assert.equal(details('k2'), 1)
    assert.match(await l('.lamp-fault').innerText(), /03/)
    const fault = await l('.lamp-fault').boundingBox()
    const previous = await l('.slide-note strong').boundingBox()
    assert(fault.y + fault.height <= previous.y)
    await page.waitForTimeout(540)
    await shoot('error')
    online = true
    await l('.lamp-fault').click()
    await lit('k2')
    assert.equal(details('k2'), 2)
    await page.evaluate(() => (navigator.connection.saveData = true))
    await play.click()
    await page.waitForTimeout(2200)
    assert.equal(details('h3'), 0)
    await l('.screen-preparing').waitFor()
    assert.equal(await picture('k2').count(), 1)
    last.resolve()
    await lit('h3')
    assert.equal(details('h3'), 1)
    await play.click()
    await page.evaluate(() => (navigator.connection.saveData = false))
    await page.keyboard.press('Home')
    await lit('h1')
    await play.click()
    await hold('p4')
    await page.evaluate(async () => {
      const { tray } = await import('/src/selection.ts')
      tray.toggle('p4')
    })
    await page.waitForFunction(
      () => ![...document.querySelectorAll('.projected-slide img')].some((im) => im.src.endsWith('/p4.webp')),
    )
    assert.equal(await picture('h1').count(), 1)
    await play.click()
    assert.deepEqual(errors, [])
    console.log(
      engine,
      width,
      'single proof, hold, pause and resume, delayed error, retry, data saver and withdrawal passed',
    )
  } finally {
    first.resolve()
    last.resolve()
    await page.close()
  }
}
let browser
try {
  await app.listen()
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
          args: [
            '--disable-background-networking',
            '--disable-component-update',
            '--disable-sync',
            '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
          ],
        }
      : {},
  )
  for (const [w, h] of [
    [390, 844],
    [1440, 900],
  ])
    await check(browser, w, h)
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
