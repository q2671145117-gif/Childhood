import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const app = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'silent',
  cacheDir: 'node_modules/.vite-atlas-' + engine,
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
    const p = await browser.newPage({
      viewport: initial,
      hasTouch: phone,
      isMobile: phone && engine !== 'firefox',
      locale: 'zh-CN',
      reducedMotion: phone ? 'reduce' : 'no-preference',
    })
    p.setDefaultTimeout(11000)
    const errors = []
    const get = (s) => p.locator(s)
    const ready = async () => get('.atlas-sea[data-painted]').waitFor()
    const houses = get('.atlas-house')
    const hour = get('.atlas-hour')
    const live = get('.atlas-house[data-here]')
    const night = () => get('.atlas[data-dusk] .atlas-sea[data-painted]').waitFor()
    let fail = false
    const files = []
    let hold
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('**/*', async (route) => {
      const r = route.request()
      if (!r.url().startsWith(root)) {
        errors.push('External request')
        return route.abort()
      }
      const src = new URL(r.url()).pathname
      if (r.resourceType() === 'image' && src.startsWith('/src/atlas/')) {
        files.push(src)
        if (fail) return route.abort()
        if (hold) {
          await hold
          return route.abort()
        }
      }
      return route.continue()
    })
    await p.goto(root + '#/find', { waitUntil: 'domcontentloaded' })
    if (phone) await get('.toggle').click()
    else {
      await get('a.chapter-link').first().focus()
      await p.keyboard.press('ArrowDown')
    }
    const home = get('nav .quick-links [href="#/map"]')
    await home.waitFor()
    if (!phone) await p.waitForFunction(() => document.activeElement?.matches('.quick-links a[href="#/map"]'))
    assert.equal(files.length, 0)
    await home.click()
    await ready()
    assert.equal(files.length, 1)
    assert(files[0].includes(phone ? 'vertical' : 'island'))
    assert.equal(await houses.count(), 6)
    assert.equal(await live.getAttribute('href'), '#/dates/train')
    const steps = await p.evaluate(() => history.length)
    if (engine === 'chromium') {
      const pdf = await p.pdf({ format: 'A4', preferCSSPageSize: true })
      assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, 1)
      assert.equal(
        pdf.toString('latin1').match(/\/URI\s*\(/g)?.length,
        7,
        'six public stops and a return link',
      )
      await ready()
      assert(await hour.isEnabled(), 'return from print with the same painting')
    }
    // A second visit can cancel a pending plate, or retry one that never arrived.
    const blocked = Promise.withResolvers()
    hold = blocked.promise
    try {
      await hour.click()
      await get('.atlas-hour[aria-label="取消切换"]').waitFor()
      assert.equal(await get('.atlas-sea picture[data-developed]').count(), 1)
      await hour.click()
      assert.equal(await get('.atlas-sea picture').count(), 1)
    } finally {
      hold = null
      blocked.resolve()
    }
    fail = true
    await hour.click()
    await get('.atlas-retry').waitFor()
    assert.equal(await get('.atlas[data-dusk]').count(), 0)
    await ready()
    fail = false
    await hour.click()
    await night()
    const loaded = files.length
    await hour.click()
    await hour.click()
    await night()
    assert.equal(files.length, loaded)
    await p.keyboard.press('ArrowLeft')
    assert.equal(await live.getAttribute('href'), '#/kids/colors')
    assert(await live.evaluate((el) => document.activeElement === el))
    if (phone) assert.equal(await get('.atlas-flight g').evaluate((el) => el.style.opacity), '0')
    else
      await p.waitForFunction(() => Number(document.querySelector('.atlas-flight g')?.style.opacity) > 0.45)
    await p.keyboard.press('End')
    await p.keyboard.press('ArrowRight')
    assert.equal(await live.getAttribute('href'), '#/teacher')
    assert.equal(await p.evaluate(() => history.length), steps)
    await p.keyboard.press('Enter')
    await get('.hall').waitFor()
    await p.goBack()
    await night()
    assert.equal(await live.getAttribute('href'), '#/teacher')
    assert(await live.evaluate((el) => document.activeElement === el), 'restore the chosen door on Back')
    // Every stop works from its paper caption and the painting above it.
    const sizes = phone
      ? [
          [320, 568],
          [375, 667],
          [430, 932],
          [568, 320],
          [844, 390],
          [390, 844],
        ]
      : [
          [768, 1024],
          [820, 1180],
          [1024, 720],
          [1280, 720],
          [1920, 1080],
          [1440, 900],
        ]
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      await p.waitForFunction(
        () => !!document.querySelector('.atlas[data-tall]') === matchMedia('(max-aspect-ratio:5/6)').matches,
      )
      await night()
      const result = await houses.evaluateAll((list) => {
        const hit = (node, x, y) => document.elementFromPoint(x, y)?.closest('a') === node
        const captions = list.map((a) => a.querySelector('span').getBoundingClientRect())
        const visible = list.every((a, i) => {
          const r = a.getBoundingClientRect()
          const s = captions[i]
          return (
            hit(a, r.x + r.width / 2, r.y + r.height * 0.5) && hit(a, s.x + s.width / 2, s.y + s.height / 2)
          )
        })
        const separate = captions.every((r, i) =>
          captions.every(
            (s, j) => i === j || r.right < s.left || r.bottom < s.top || s.right < r.left || s.bottom < r.top,
          ),
        )
        const page = document.documentElement
        // Register the lit windows, lamp and train itself in each painted map.
        const tall = !!document.querySelector('.atlas[data-tall]')
        const box = document.querySelector('.atlas-sea').getBoundingClientRect()
        const doors = tall
          ? [
              [305, 290],
              [754, 252],
              [930, 643],
              [295, 621],
              [230, 905],
              [668, 883],
            ]
          : [
              [373, 283],
              [792, 232],
              [1391, 239],
              [1187, 466],
              [657, 443],
              [258, 451],
            ]
        const hits = doors.flatMap(([x, y], i) =>
          hit(
            list[i],
            box.left + (box.width * x) / (tall ? 1024 : 1536),
            box.top + (box.height * y) / (tall ? 1536 : 1024),
          )
            ? []
            : [i],
        )
        return [page.scrollWidth <= innerWidth, separate, visible, hits]
      })
      assert.deepEqual(result, [true, true, true, []], 'six visible doors at ' + width + '×' + height)
    }
    await houses.nth(4).click()
    await get('.pick-key[aria-pressed=true]').waitFor()
    if (phone && (await p.evaluate(() => window.navigation?.canGoBack))) {
      const entry = await p.evaluate(() => navigation.currentEntry.key)
      await get('.toggle').tap()
      await get('.top.expanded').waitFor()
      await p.evaluate(() => history.back())
      await get('.top.expanded').waitFor({ state: 'detached' })
      assert.equal(
        await p.evaluate(() => location.hash),
        '#/find/pick',
        'Back dismisses the mobile menu first',
      )
      assert.equal(await p.evaluate(() => navigation.currentEntry.key), entry)
    }
    await get('.contact-line button').first().click()
    await p.goBack()
    await night()
    assert.equal(await houses.nth(4).getAttribute('href'), '#/screening')
    await houses.nth(4).click()
    await get('.screen-stage').waitFor()
    await get('.screening a[href="#/find/pick"]').first().click()
    await get('.pick-key[aria-pressed=true]').click()
    await get('.pick-key[aria-pressed=false]').waitFor()
    await p.goBack()
    await get('.screen-stage').waitFor()
    await p.goForward()
    await get('.pick-key[aria-pressed=false]').waitFor()
    await p.goBack()
    await get('.screen-stage').waitFor()
    await p.goBack()
    await night()
    fail = true
    await p.reload({ waitUntil: 'domcontentloaded' })
    await get('.atlas-retry').waitFor()
    assert.equal(await houses.count(), 6)
    fail = false
    await get('button.atlas-retry').click()
    await ready()
    assert.deepEqual(errors, [])
    await p.close()
    console.log(
      'Direct stops, print, selection, night, rotation, retry and Back passed',
      engine,
      initial.width,
    )
  }
} finally {
  await browser?.close()
  await app.close()
}
