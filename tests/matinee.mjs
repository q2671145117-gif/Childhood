// Only the bundled short, including when simulating a new publication.
// PLANE_BROWSER selects any installed Playwright engine.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium, firefox, webkit } from 'playwright'

const engine = process.env.PLANE_BROWSER || 'chromium'
const native = engine === 'webkit'
const kind = native ? 'mp4' : 'webm'
const clip = { name: crypto.randomUUID() + '.' + kind, intensity: 70, mode: 'all' }
let published = null,
  reads = 0
const site = await createServer({
  mode: 'test',
  cacheDir: 'node_modules/.vite-matinee-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'matinee-fixtures',
      enforce: 'pre',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/rest/v1/rpc/childhood_public_film') {
            res.setHeader('Content-Type', 'application/json')
            return res.end(JSON.stringify(published))
          }
          if (req.url === '/functions/v1/childhood-film/media/' + clip.name)
            req.url = '/films/paper-plane.' + kind
          if (req.url === '/films/paper-plane.' + kind) reads++
          next()
        })
      },
      resolveId(source, importer) {
        if (source === './cloud/environment' && importer?.endsWith('/src/film.ts')) return '\0matinee-test'
      },
      load(id) {
        if (id === '\0matinee-test')
          return "export const cloud={url:location.origin,key:'sb_publishable_offline_fixture'}"
      },
    },
  ],
})
const failures = []
let browser
try {
  await site.listen()
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  for (const phone of [false, true]) {
    const viewport = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }
    const p = await browser.newPage({
      viewport,
      isMobile: phone && engine !== 'firefox',
      hasTouch: phone,
      reducedMotion: phone ? 'reduce' : 'no-preference',
      serviceWorkers: 'block',
    })
    p.setDefaultTimeout(native ? 37000 : 18000)
    p.on('pageerror', (e) => failures.push(e.message))
    const home = site.resolvedUrls.local[0]
    await p.route('**/*', (r) => (r.request().url().startsWith(home) ? r.continue() : r.abort()))
    await p.addInitScript(() =>
      Object.defineProperty(navigator, 'connection', {
        value: Object.assign(new EventTarget(), { effectiveType: '4g', downlink: 9, saveData: false }),
      }),
    )
    const mode = p.locator('.matinee[open]')
    const watch = p.locator('.film-expand')
    const back = p.locator('.matinee-back')
    const play = () =>
      p.waitForFunction(() => {
        const v = document.querySelector('video')
        return v && !v.paused && v.currentTime > 0
      })
    const pause = () => p.waitForFunction(() => document.querySelector('video')?.paused)
    const at = (time) =>
      p.waitForFunction((t) => {
        const v = document.querySelector('video')
        return v && !v.seeking && Math.abs(t - v.currentTime) < 0.18
      }, time)
    published = phone ? clip : null
    reads = 0
    await p.goto(home + '#/')
    if (phone) {
      await p.locator('.film-key').waitFor()
      assert.equal(reads, 0)
      await p.locator('.film-key').click()
    }
    await play()
    await p.evaluate(() => {
      window.original = document.querySelector('video')
    })

    if (phone) {
      // The phone sees the full width of the landscape custom reel.
      await p.locator('[data-winding="horizontal"] .projection-field').waitFor()
      const size = await p.evaluate(() => {
        const v = window.original,
          r = v.getBoundingClientRect()
        return [
          r.width,
          r.height,
          r.top,
          document.querySelector('.hero .mast').getBoundingClientRect().bottom,
          v.videoWidth / v.videoHeight,
        ]
      })
      assert(
        Math.abs(size[0] / size[1] - size[4]) < 0.006 && Math.abs(size[0] - 390) < 1 && size[2] > size[3],
      )
    } else assert.equal(await p.locator('.projection-field').count(), 0)
    const depth = await p.evaluate(() => history.length)
    await watch.click()
    await mode.waitFor()
    await play()
    assert.equal(await p.evaluate(() => history.length), depth + 1)
    assert(
      await p.evaluate(
        () => window.original === document.querySelector('dialog video') && window.original.muted,
      ),
    )
    assert.equal(await p.locator('video').count(), 1)
    // Some native readers rewind a loop and pause it before firing seeked.
    // An implicit stop while running should recover, a manual pause should stick.
    await p.evaluate(() => {
      window.original.pause()
      window.original.currentTime = 0
    })
    await play()
    assert.equal(
      await mode
        .locator('h2')
        .innerText()
        .then((x) => x.includes(phone ? '光影片段' : '纸飞机')),
      true,
    )
    if (phone) {
      await mode.locator('.film-track canvas[data-ready]').first().waitFor()
      await mode.locator('.film-track button').nth(2).click()
      await pause()
      const now = await p.evaluate(() => window.original.currentTime)
      assert(now >= 3 && now < 5.1)
    } else {
      await mode.locator('.matinee-film').click()
      await pause()
    }

    const stillFrame = await p.evaluate(() => window.original.currentTime)
    await p.evaluate(() => {
      window.original.currentTime = 0
    })
    await at(0)
    assert(await p.evaluate(() => window.original.paused))
    await p.evaluate((t) => {
      window.original.currentTime = t
    }, stillFrame)
    await at(stillFrame)
    for (const effectiveType of ['3g', '4g']) {
      await p.evaluate((state) => {
        Object.assign(navigator.connection, { effectiveType: state, downlink: state === '3g' ? 1.5 : 7.3 })
        navigator.connection.dispatchEvent(new Event('change'))
      }, effectiveType)
      await p.waitForTimeout(180)
      assert(await mode.isVisible())
      assert(await p.evaluate(() => !!history.state?.short))
      assert.equal(await p.evaluate(() => history.length), depth + 1)
      await at(stillFrame)
    }
    await mode.locator('input').focus()
    await p.keyboard.press('Home')
    await at(0)
    await p.keyboard.press('ArrowRight')
    await at(1)
    await mode.locator('input').evaluate((n) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(n, '3.5')
      n.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await at(3.5)
    if (!phone) {
      // Extra-wide viewing space exposes the two side controls even on
      // the landscape fixture. The wheel pauses and jogs in both directions.
      await p.setViewportSize({ width: 1840, height: 695 })
      const reel = mode.locator('.film-jog [role=slider]')
      await reel.waitFor()
      const box = await reel.boundingBox()
      await reel.focus()
      const now = () => p.evaluate(() => window.original.currentTime)
      await p.keyboard.press('ArrowRight')
      await p.waitForFunction(() => Math.abs(window.original.currentTime - 3.6) < 0.045)
      await p.mouse.click(box.x + box.width * 0.21, box.y + box.height * 0.5)
      await p.waitForFunction(() => Math.abs(window.original.currentTime - 3.5) < 0.045)
      await p.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.14)
      await p.mouse.down()
      for (let i = 1; i <= 8; i++)
        await p.mouse.move(
          box.x + box.width * (0.5 + 0.36 * Math.sin((i * Math.PI) / 16)),
          box.y + box.height * (0.5 - 0.36 * Math.cos((i * Math.PI) / 16)),
        )
      await p.mouse.up()
      await pause()
      assert(Math.abs((await now()) - 4.167) < 0.13)
      await p.setViewportSize(viewport)
      await reel.waitFor({ state: 'detached' })
    }
    await mode.locator('[aria-label="旋转画面"]').click()
    await p.waitForFunction(() => {
      const frame = document.querySelector('.matinee-view').getBoundingClientRect()
      const video = document.querySelector('.matinee-film video').getBoundingClientRect()
      return (
        Math.abs(frame.width - video.width) < 2 &&
        Math.abs(frame.height - video.height) < 2 &&
        getComputedStyle(document.querySelector('.matinee-film video')).objectFit === 'contain'
      )
    })
    await mode.locator('[aria-label="从头播放"]').click()
    await play()
    if (phone) {
      await p.setViewportSize({ width: 844, height: 390 })
      await mode.locator('[aria-label="旋转画面"]').waitFor()
      await mode.locator('[data-quiet]').waitFor()
      await mode.locator('.matinee-film').click()
      await pause()
      await mode.locator('.matinee-controls button').first().click()
      await play()
      await p.setViewportSize(viewport)
    } else if (engine === 'chromium' && (await p.evaluate(() => document.fullscreenEnabled))) {
      await mode.locator('[aria-label="全屏观看"]').click()
      await p.waitForFunction(() => document.fullscreenElement?.classList.contains('matinee-room'))
      await mode.locator('[aria-label="退出全屏"]').click()
      await p.waitForFunction(() => !document.fullscreenElement)
    }
    await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await pause()
    await p.evaluate(() => {
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await play()
    await back.click()
    await mode.waitFor({ state: 'detached' })
    await play()
    assert(
      await p.evaluate(
        () =>
          window.original === document.querySelector('.film-light video') && !document.body.style.overflow,
      ),
    )
    if (phone) {
      await p.locator('.toggle').click()
      await p.locator('.top.expanded').waitFor()
    }
    await p.goForward()
    await p.locator('.top.expanded').waitFor({ state: 'detached' })
    await mode.waitFor()
    await p.goBack()
    await mode.waitFor({ state: 'detached' })
    await watch.click()
    await mode.waitFor()
    await p.keyboard.press('Escape')
    await mode.waitFor({ state: 'detached' })
    if (!native) assert.equal(reads, 1, 'opening and re-opening a clip must share the existing buffer')
    if (phone) {
      await watch.click()
      await mode.waitFor()
      published = null
      await p.evaluate(() => dispatchEvent(new Event('childhood-in-light-63-film')))
      await mode.waitFor({ state: 'detached' })
      await p.getByRole('button', { name: '播放纸飞机短片' }).waitFor()
      assert(await p.evaluate(() => !document.querySelector('video')?.src))
    } else {
      await p.locator('.film-return').click()
      await pause()
      await p.locator('.frame-info').waitFor()
    }
    assert.equal(await p.evaluate(() => !!history.state?.short), false)
    assert(
      await p.evaluate(
        () => getComputedStyle(document.body).overflowY !== 'hidden' && !document.querySelector('main').inert,
      ),
      'forward and back releases mobile navigation and scroll',
    )
    await p.close()
    console.log(engine, viewport.width, 'short film, frame cues, controls, visibility and history passed')
  }
  assert.deepEqual(failures, [])
} finally {
  await browser?.close()
  await site.close()
}
