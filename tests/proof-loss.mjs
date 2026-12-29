// Run with node tests/proof-loss.mjs. Use only the bundled, fictional photo set.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const responsive = `
const example = seed.find(p => p.id === 'h1')
example.metadata = {srcSet: example.thumb + ' 480w, ' + example.src + ' 1672w'}
`
const cacheDir = await mkdtemp(join(tmpdir(), 'proof-loss-'))
const server = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'responsive-demo-proof',
      enforce: 'pre',
      transform(code, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return code + responsive
      },
    },
  ],
})
let browser
try {
  await server.listen()
  const url = server.resolvedUrls.local[0]
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const width of [390, 1440]) {
    const mobile = width === 390
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 844 : 900 },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: mobile ? 'reduce' : 'no-preference',
    })
    page.setDefaultTimeout(10000)
    const errors = [],
      requests = []
    page.on('pageerror', (err) => errors.push(err.message))
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } }),
    )
    // The day itself can warm its neighbours, including the first search
    // result and the cover of the newest month. Block them from the outset.
    const broken = new Set([
      'h1-t.webp',
      'p6.webp',
      'k7.webp',
      'k7-t.webp',
      'k1-t.webp',
      'h2-t.webp',
      'h4.webp',
      'h4-t.webp',
    ])
    await page.route('**/*', (route) => {
      const path = route.request().url()
      if (!path.startsWith(url)) {
        errors.push('Unexpected remote request')
        return route.abort()
      }
      if (path.includes('/photos/')) {
        const file = path.split('/').pop()
        requests.push(file)
        if (broken.has(file)) return route.abort()
      }
      return route.continue()
    })
    const visit = (hash) => page.goto(url + '#/' + hash, { waitUntil: 'domcontentloaded' })
    const lost = async (selector) => {
      const img = page.locator(selector + '[data-proof-lost]').first()
      await img.waitFor()
      assert(
        await img.evaluate(
          (el) =>
            !el.currentSrc &&
            el.width > 0 &&
            el.height > 0 &&
            getComputedStyle(el).backgroundImage.includes('svg'),
        ),
      )
    }
    await visit('dates/2026-07-16')
    const day = (id) => '.day-row img[data-print-source="' + id + '"]'
    await lost(day('h1'))
    await lost(day('k7'))
    await page.locator(day('p6') + '[data-fallback][data-on]').waitFor()
    if (mobile) {
      // Data Saver exposes only the visible rows. k6 is the fourth row on
      // a phone and shares the first row on desktop. Scroll as a reader
      // would before checking the healthy print and the full request set.
      assert.equal(requests.includes('k6.webp'), false)
      assert.equal(await page.locator(day('k6')).count(), 0)
      await page.evaluate(() =>
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }),
      )
    }
    await page.locator(day('k6') + '[data-on]').waitFor()
    // The browser already picked h1's thumbnail, even though its src points at the display.
    assert.deepEqual(requests.filter((file) => /^(h1|k7|p6|k6)(-t)?\.webp$/.test(file)).sort(), [
      'h1-t.webp',
      'k6.webp',
      'k7-t.webp',
      'k7.webp',
      'p6-t.webp',
      'p6.webp',
    ])
    broken.delete('k7.webp')
    broken.delete('k7-t.webp')
    await page.locator(day('k7')).click()
    await page.locator('.pv [data-slot="0"] .pv-loaded').first().waitFor()
    await page.goBack()
    await page.locator('dialog.pv').waitFor({ state: 'detached' })
    await visit('kids/wall')
    await lost('.instant img')
    await visit('find')
    await lost('.contact-line img')
    await lost('.magnifier img')
    await visit('dates/year')
    await lost('.stamp-paper img')
    await visit('dates/calendar')
    await lost('.ar-month-strip img')
    await lost('.ar-frame img')
    if (!mobile) {
      await page.locator('.ar-days a').first().hover()
      await lost('.calendar-print img')
    }
    assert.deepEqual(errors, [])
    await page.close()
    console.log('Public tile fallbacks and viewer recovery passed at ' + width + 'px')
  }
} finally {
  await browser?.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
}
