// node tests/viewer-motion.mjs [--screenshots]
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const fixture = `
const originals = seed.slice()
for (let i = 0; i < 5000; i++) {
  const p = originals[i % originals.length]
  seed.push({ ...p, id: 'test-' + i, title: '春日来信 ' + (i + 1) })
}
`
const app = await createServer({
  mode: 'test',
  cacheDir: 'node_modules/.vite-viewer',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'viewer-reel',
      enforce: 'pre',
      transform(code, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return code + fixture
      },
    },
  ],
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
    page.setDefaultTimeout(10000)
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/*', (route) =>
      route.request().url().startsWith(url) ? route.continue() : route.abort(),
    )
    const view = page.locator('dialog.pv')
    const input = view.getByLabel('照片序号', { exact: true })
    const capture = async (name) => {
      if (!process.argv.includes('--screenshots')) return
      await page.evaluate(() => document.fonts.ready)
      await page.screenshot({ path: '/tmp/viewer-' + width + '-' + name + '.png', animations: 'disabled' })
    }
    await page.goto(url + '#/find')
    await page.evaluate(() => {
      window.jumps = 0
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          if (record.target.dataset.slot === 'past') window.jumps++
        }
      })
      observer.observe(document.body, { subtree: true, attributeFilter: ['data-slot'] })
    })
    const search = page.getByRole('searchbox')
    await search.fill('春日来信')
    await page.locator('.contact button[data-place="0"]').click()
    await view.locator('[data-slot="0"] .pv-loaded').waitFor()
    const depth = await page.evaluate(() => history.length)
    await view.locator('.pv-counter').click()
    await input.fill('5001')
    assert(await view.getByRole('button', { name: '跳转', exact: true }).isDisabled())
    await input.fill('4002')
    await view.locator('.pv-proof img').evaluate((img) => img.decode())
    assert.equal(await view.getAttribute('data-print-id'), 'test-0')
    await capture('dial')
    await input.press('Enter')
    await view.locator('[data-slot="past"]').waitFor({ state: 'detached' })
    await view.locator('[data-slot="0"] .pv-loaded').waitFor()
    assert.equal(await view.getAttribute('data-print-id'), 'test-4001')
    assert.equal(await page.evaluate(() => window.jumps), 1)
    assert((await view.locator('.pv-film button').count()) < 40)
    await page.keyboard.press('g')
    await input.press('Escape')
    assert.equal(await input.count(), 0)
    await page.keyboard.press('i')
    const day = view.getByRole('link', { name: '看这一天' })
    await day.waitFor()
    await capture('day')
    assert.equal(await page.evaluate(() => history.length), depth)
    await day.click()
    await page.locator('.ar-day-head').waitFor()
    assert.equal(new URL(page.url()).hash, '#/dates/2026-07-16')
    const atPrint = (id) => page.locator('.day-row button[tabindex="0"] img[data-print-source="' + id + '"]')
    await atPrint('test-4001').waitFor()
    const where = await atPrint('test-4001').boundingBox()
    assert(where.y >= 0 && where.y < height, 'the chosen photo is in view')
    assert(!(await page.evaluate(() => JSON.stringify(history.state).includes('test-4001'))))
    await atPrint('test-4001').click()
    await view.locator('[data-slot="0"] .pv-loaded').waitFor()
    await page.keyboard.press('ArrowRight')
    await view.locator('[data-slot="0"] .pv-loaded').waitFor()
    const following = await view.getAttribute('data-print-id')
    assert.notEqual(following, 'test-4001')
    await page.keyboard.press('i')
    await view.getByRole('link', { name: '回到这一天' }).click()
    await atPrint(following).waitFor()
    assert.equal(await page.evaluate(() => history.length), depth + 1)
    await page.goBack()
    await search.waitFor()
    assert.equal(await search.inputValue(), '春日来信')
    assert.equal(await view.count(), 0)
    await page.locator('.contact button[data-place="0"]').click()
    await view.waitFor()
    await page.keyboard.press('g')
    await input.fill('２００')
    await input.press('Enter')
    await page.keyboard.press('ArrowRight')
    assert.equal(await view.getAttribute('data-print-id'), 'test-200')
    assert.equal(await view.locator('[data-slot="past"]').count(), 0)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await view.locator('.pv-counter').click()
    await view.getByRole('button', { name: '末张' }).click()
    assert.equal(await view.getAttribute('data-print-id'), 'test-4999')
    assert.equal(await view.locator('[data-slot="past"]').count(), 0)
    await page.keyboard.press('Escape')
    await view.waitFor({ state: 'detached' })
    await page.close()
  }
  assert.deepEqual(errors, [])
  console.log('Viewer frame entry, date navigation, search restoration and reduced motion passed')
} finally {
  await browser?.close()
  await app.close()
}
