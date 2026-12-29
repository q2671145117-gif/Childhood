// Follow a chosen orbit preview into the very same place in the day.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const app = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'silent',
  cacheDir: 'node_modules/.vite-orbit-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
let browser
try {
  await app.listen()
  const root = app.resolvedUrls.local[0]
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  for (const phone of [true, false]) {
    const size = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }
    const p = await browser.newPage({
      viewport: size,
      hasTouch: phone,
      isMobile: phone && engine !== 'firefox',
      locale: 'zh-CN',
      acceptDownloads: true,
      reducedMotion: 'no-preference',
    })
    p.setDefaultTimeout(15000)
    const $ = (s) => p.locator(s)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const date = '2026-07-16'
    const name = '天上有只小狗'
    const large = $('main .dial-print[aria-current=date]')
    const dial = $('main .dial-jump select')
    const small = $('main .orbit-samples button').nth(3)
    const golden = $('main .day-row [data-number="3"]')
    await p.addInitScript(() => {
      const observe = new MutationObserver(() => {
        if (
          document.querySelector('.previous-room .time-room') &&
          document.querySelector('.travelling-print')
        )
          window.travelled = true
      })
      observe.observe(document, { childList: true, subtree: true })
    })
    const choose = async () => {
      await dial.selectOption(date)
      await small.waitFor()
      assert((await small.getAttribute('aria-label')).includes(name))
      await small.click()
      await p.waitForFunction(
        () => document.querySelector('main .dial-print[aria-current]')?.dataset.sample === '3',
      )
      await p.waitForFunction(
        () => document.querySelector('main .dial-print[aria-current] img[data-print-source]')?.naturalWidth,
      )
    }
    const back = async () => {
      await small.waitFor()
      assert.equal(await dial.inputValue(), date)
      assert.equal(await small.getAttribute('aria-pressed'), 'true')
      assert.equal(await large.getAttribute('data-sample'), '3')
      const state = await p.evaluate(() => history.state)
      assert.deepEqual(state.diarySample, { day: date, at: 3 })
      assert(!JSON.stringify(state).includes(name))
    }
    await p.goto(root + '#/dates')
    await choose()
    await large.click()
    await golden.waitFor()
    await p.waitForFunction(() => window.travelled)
    await $('.travelling-print').waitFor({ state: 'detached' })
    assert((await golden.getAttribute('aria-label')).includes(name))
    const box = await golden.boundingBox()
    assert(box.y > 70 && box.y + box.height < size.height + 1)
    assert.equal(await p.evaluate(() => history.state.dayPick), undefined)
    await $('main .ar-back').click()
    await back()
    await $('main .dial-day').click()
    await $('main .ar-day-head time').waitFor()
    assert.equal(await p.evaluate(() => scrollY), 0)
    assert.equal(await $('[data-located]').count(), 0)
    await p.goBack()
    await back()
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await p.evaluate(() => {
      window.travelled = false
    })
    await large.click()
    await golden.waitFor()
    assert.equal(await p.evaluate(() => window.travelled), false)
    await p.goBack()
    await back()
    await p.reload()
    await back()
    assert.deepEqual(errors, [])
    await p.close()
    console.log(
      'Orbit preview, return position, date link, reduced motion and reload passed',
      engine,
      size.width,
    )
  }
} finally {
  await browser?.close()
  await app.close()
}
