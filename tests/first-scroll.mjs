// Stop the animation import in flight. The first scroll should still fold the
// cover into the story. Its corners may not jump on the hand-off, even after
// a rotation or a change to reduced motion. All data is local to Vite.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const app = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'error',
  cacheDir: 'node_modules/.vite-first-scroll-' + engine,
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
    const initial = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }
    const rotated = phone ? { width: 844, height: 390 } : { width: 1100, height: 540 }
    const p = await browser.newPage({
      viewport: initial,
      hasTouch: phone,
      isMobile: phone && engine !== 'firefox',
      locale: 'zh-CN',
      reducedMotion: 'no-preference',
    })
    p.setDefaultTimeout(12000)
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    const covers = []
    const gate = Promise.withResolvers()
    let waiting = false
    await p.route('**/*', async (r) => {
      const url = r.request().url()
      if (/\/photos\/(?:sky|h1)\.webp$/.test(url)) covers.push(url.split('/').pop())
      if (!url.startsWith(root) && !/^(blob|data):/.test(url)) {
        errors.push('External request')
        return r.abort()
      }
      if (url.includes('/src/homeMotion.ts')) {
        waiting = true
        await gate.promise
      }
      return r.continue()
    })
    const scroll = async (fraction) => {
      await p.evaluate((fraction) => scrollTo(0, Math.round(innerHeight * fraction)), fraction)
      await p.waitForFunction(() => {
        const hero = document.querySelector('.hero')
        return (
          hero?.hasAttribute('data-print') &&
          hero.querySelector('.cover-tools').inert &&
          hero.querySelector('.finder').tabIndex === 0 &&
          getComputedStyle(hero).position === 'sticky'
        )
      })
      await p.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
      )
      const r = await p.locator('.hero').boundingBox()
      assert(r && r.y > 0 && r.height / p.viewportSize().height < 0.86, JSON.stringify(r))
    }
    // A reload with a saved position should not await the missing import.
    if (!phone) await p.addInitScript(() => history.replaceState({ y: Math.round(innerHeight * 0.44) }, ''))
    await p.goto(root + '#/', { waitUntil: 'domcontentloaded' })
    await p.locator('.home[data-bridged] .story-note').waitFor()
    if (!phone) await p.waitForFunction(() => Math.abs(scrollY - innerHeight * 0.44) < 2)
    await p.locator('.hero[data-phase=ready]').waitFor()
    assert.deepEqual(covers, [phone ? 'sky.webp' : 'h1.webp'])
    await scroll(0.44)
    assert(waiting)
    await p.waitForFunction(() => getComputedStyle(document.querySelector('.darkroom .dawn')).opacity === '0')
    // The little plane should fly on a completely stalled connection.
    await p
      .locator('.send-plane')
      .evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    const landed = () =>
      Number(document.querySelector('.flight mask path').getAttribute('stroke-dashoffset')) < 0.01
    await p.waitForFunction(landed)
    await p.locator('button.send-plane').click()
    assert(!(await p.evaluate(landed)))
    await p.waitForFunction(landed)
    await scroll(0.44)
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await p.waitForFunction(
      () =>
        !document.querySelector('.home')?.hasAttribute('data-bridged') &&
        !document.querySelector('.cover-tools').inert &&
        !document.querySelector('.hero').style.transform,
    )
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await p.locator('.home[data-bridged]').waitFor()
    await p.setViewportSize(rotated)
    await scroll(0.52)
    if (!phone) {
      await p.setViewportSize(initial)
      await scroll(0.44)
    }
    await p.evaluate(() => {
      const elements = Array.from(document.querySelectorAll('.hero, .frames, .memory'))
      const samples = (window.samples = [])
      let after = 0
      function sample() {
        samples.push(
          elements.map((el) => {
            const { x, y, width, height } = el.getBoundingClientRect()
            return [x, y, width, height]
          }),
        )
        if (!document.querySelector('.home')?.hasAttribute('data-still') && ++after > 12) {
          window.captured = true
          return
        }
        requestAnimationFrame(sample)
      }
      sample()
    })
    gate.resolve()
    await p.waitForFunction(() => window.captured)
    const result = await p.evaluate(() => {
      const max = window.samples[0].map((reference, i) =>
        Math.max(...window.samples.flatMap((sample) => sample[i].map((v, j) => Math.abs(v - reference[j])))),
      )
      return { max, frames: window.samples.length }
    })
    assert(
      result.max.every((delta) => delta < 1),
      JSON.stringify(result),
    )
    await p.setViewportSize(initial)
    await p.evaluate(() => scrollTo(0, 0))
    await p.waitForFunction(
      () =>
        !document.querySelector('.cover-tools').inert && document.querySelector('.finder').tabIndex === -1,
    )
    // Choose the stills first. Automatic film startup is asynchronous.
    await p.locator('.take-up').click()
    await p.locator('.negative-strip').waitFor()
    await p.keyboard.press('Escape')
    await p.locator('.negative-strip').waitFor({ state: 'detached' })
    // A tap over a vanished filmstrip should open the visible print.
    await p.evaluate(() => scrollTo(0, Math.round(innerHeight * 0.17)))
    await p.waitForFunction(() => {
      const tools = document.querySelector('.cover-tools')
      return tools.inert && Number(getComputedStyle(tools).opacity) < 0.08
    })
    const dial = await p.locator('.take-up').boundingBox()
    const point = { x: dial.x + dial.width / 2, y: dial.y + dial.height / 2 }
    assert.equal(await p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.className, point), 'finder')
    if (phone) await p.touchscreen.tap(point.x, point.y)
    else await p.mouse.click(point.x, point.y)
    await p.locator('.pv').waitFor()
    assert.equal(await p.locator('.negative-strip').count(), 0)
    await p.goBack()
    await p.locator('.pv').waitFor({ state: 'detached' })
    await p.evaluate(() => scrollTo(0, 0))
    await p.locator('.take-up').click()
    await p.locator('.negative-strip').waitFor()
    await scroll(0.44)
    await p.locator('.negative-strip').waitFor({ state: 'detached' })
    await p.locator('.finder').click()
    await p.locator('.pv').waitFor()
    await p.goBack()
    await p.locator('.pv').waitFor({ state: 'detached' })
    await p.waitForFunction(
      () => Math.abs(scrollY - innerHeight * 0.44) < 2 && document.querySelector('.hero[data-print]'),
    )
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await p.waitForFunction(
      () => !document.querySelector('.cover-tools').inert && !document.querySelector('.hero').style.transform,
    )
    assert.deepEqual(errors, [])
    console.log(engine, initial.width, 'mid-scroll switch', result)
    await p.close()
  }
} finally {
  await browser?.close()
  await app.close()
}
