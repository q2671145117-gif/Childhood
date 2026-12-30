// node tests/plane.mjs [--screenshots]. Only local demonstration data and bundled clips.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
assert(['chromium', 'firefox', 'webkit'].includes(engine))
const browserType = { chromium, firefox, webkit }[engine]
const native = engine === 'webkit'
let currentReads
let unavailable = false
const clip = { name: crypto.randomUUID() + (native ? '.mp4' : '.webm'), intensity: 75, mode: 'all' }

// Exercise the public film API in isolation. The rest of the exhibition stays local.
const site = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir: 'node_modules/.vite-plane-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'test-public-film',
      enforce: 'pre',
      configureServer(server) {
        // WebKit's native media reader bypasses Playwright routing. Observe
        // its actual localhost requests, including Range, at the origin.
        if (!native) return
        server.middlewares.use((req, res, next) => {
          if (req.url === '/films/paper-plane.mp4') {
            currentReads.plane++
            if (unavailable) {
              res.statusCode = 503
              return res.end()
            }
          } else if (req.url === '/functions/v1/childhood-film/media/' + clip.name) {
            currentReads.public++
            req.url = '/films/paper-plane.mp4'
          }
          next()
        })
      },
      resolveId(source, importer) {
        if (source === './cloud/environment' && importer?.endsWith('/src/film.ts')) return '\0film-config'
      },
      load(id) {
        if (id === '\0film-config')
          return "export const cloud = { url: location.origin, key: 'sb_publishable_offline_fixture' }"
      },
    },
  ],
})
const errors = []
let browser
try {
  await site.listen()
  const url = site.resolvedUrls.local[0]
  browser = await browserType.launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  async function visit(width, { network, reduced, blocked, publication, path: entry = '#/', staged } = {}) {
    const mobile = width === 390
    const page = await browser.newPage({
      viewport: { width, height: mobile ? 844 : 900 },
      isMobile: mobile && engine !== 'firefox',
      hasTouch: mobile,
      reducedMotion: reduced ? 'reduce' : 'no-preference',
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(16000)
    page.on('pageerror', (e) => errors.push(e.message))
    const reads = { plane: 0, public: 0, metadata: 0 }
    currentReads = reads
    await page.route('**/*', async (route) => {
      const request = route.request()
      if (!request.url().startsWith(url)) return route.abort()
      const path = new URL(request.url()).pathname
      if (path === '/rest/v1/rpc/childhood_public_film') {
        reads.metadata++
        assert.equal(request.method(), 'POST')
        assert.equal(request.headers().apikey, 'sb_publishable_offline_fixture')
        assert.equal(request.headers().authorization, undefined)
        return route.fulfill({ json: (await publication?.()) ?? null })
      }
      if (staged) {
        if (path === '/src/AmbientFilm.tsx') {
          staged.imports++
          await staged.projector.promise
        }
        if (path.startsWith('/photos/')) await staged.photo.promise
      }
      if (native) return route.continue()
      if (path === '/functions/v1/childhood-film/media/' + clip.name) {
        reads.public++
        return route.fulfill({ path: 'public/films/paper-plane.webm', contentType: 'video/webm' })
      }
      if (path.startsWith('/films/paper-plane.')) reads.plane++
      return route.continue()
    })
    await page.addInitScript(
      ({ network, blocked }) => {
        Object.defineProperty(navigator, 'connection', {
          value: { effectiveType: '4g', downlink: 10, rtt: 50, saveData: false, ...network },
        })
        const play = HTMLVideoElement.prototype.play
        window.starts = []
        HTMLVideoElement.prototype.play = function () {
          const layers = document.querySelectorAll('.darkroom,.hero .frames,.hero .live.first')
          window.starts.push(
            layers.length === 3 &&
              Array.from(layers).every((el) => el.getAnimations().every((a) => a.playState === 'finished')),
          )
          if (blocked && window.starts.length === 1)
            return Promise.reject(new DOMException('needs a gesture', 'NotAllowedError'))
          return play.call(this)
        }
      },
      { network, blocked },
    )
    await page.goto(url + entry, { waitUntil: 'domcontentloaded' })
    const play = page.getByRole('button', { name: '播放纸飞机短片' })
    const video = page.locator('.film-light video')
    const playing = () =>
      page.waitForFunction(() => {
        const v = document.querySelector('.film-light[data-playing] video')
        return v && !v.paused && v.muted && v.defaultMuted && v.loop && v.playsInline && v.currentTime > 0
      })
    return { page, reads, play, video, playing }
  }

  for (const width of [1440, 390]) {
    const { page, reads, video, play, playing } = await visit(width)
    await playing()
    assert.deepEqual(await page.evaluate(() => window.starts), [true], 'wait for the iris and sharp cover')
    if (native) {
      assert(reads.plane >= 1 && !reads.public && reads.metadata === 1)
      assert((await video.getAttribute('src')).endsWith('paper-plane.mp4'))
    } else assert.deepEqual(reads, { plane: 1, public: 0, metadata: 1 })
    await page.waitForFunction(() => {
      const opacity = Number(getComputedStyle(document.querySelector('.film-light')).opacity)
      return opacity > 0 && opacity < 1
    })
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.film-light')).opacity === '1')
    assert(await page.locator('.projector-key').isHidden(), 'only the video should have a playback control')
    await page.locator('.hero .standby img.photo-h2').waitFor({ state: 'attached' })
    assert.equal(
      await page.locator('.hero .standby img').count(),
      1,
      'only anticipate one turn after playback starts',
    )
    if (width === 1440) {
      await page.getByRole('button', { name: '上一张封面' }).hover()
      await page.locator('.hero .standby img.photo-h5').waitFor({ state: 'attached' })
      assert.equal(await page.locator('.hero .standby img').count(), 2)
      assert(await video.evaluate((v) => !v.paused), 'only prepare the indicated frame, keep playing')
      await page.mouse.move(50, 210)
    }
    assert(await page.locator('.film-expand span').isVisible())
    assert(await page.locator('.film-return span').isVisible())
    if (process.argv.includes('--screenshots')) {
      await page.screenshot({
        path: join(tmpdir(), 'childhood-plane-' + engine + '-' + width + '.jpg'),
        quality: 90,
      })
    }
    if (width === 390) {
      // The two tips of the folded sheet at its furthest excursions are
      // measured on the original 1280 × 720 clip, not on a stretched crop.
      await video.evaluate((v) => v.pause())
      for (const [w, h] of [
        [390, 844],
        [320, 880],
      ]) {
        await page.setViewportSize({ width: w, height: h })
        for (const [time, left, right] of [
          [2.25, 656, 929],
          [6.25, 611, 849],
        ]) {
          await video.evaluate((v, t) => {
            v.currentTime = t
          }, time)
          await page.waitForFunction((t) => {
            const v = document.querySelector('.film-light video')
            const offset = parseFloat(getComputedStyle(v).getPropertyValue('--flight-x'))
            return !v.seeking && (t === 2.25 ? offset < -61.6 : offset > -58.8)
          }, time)
          const bounds = await video.boundingBox()
          assert(Math.abs(bounds.width / bounds.height - 16 / 9) < 0.005)
          assert(bounds.x + (left / 1280) * bounds.width > 8, 'leave space behind the wing')
          assert(bounds.x + (right / 1280) * bounds.width < w - 8, 'keep the nose on screen')
        }
      }
      await page.setViewportSize({ width: 844, height: 390 })
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('.film-light video')).transform === 'none',
      )
      await page.setViewportSize({ width, height: 844 })
      await video.evaluate((v) => v.play())
    }
    await video.evaluate((v) => (v.currentTime = v.duration - 0.2))
    await page.waitForFunction(() => {
      const v = document.querySelector('.film-light video')
      return !v.paused && v.currentTime > 0.1 && v.currentTime < 1
    })
    // Neither the decoder nor the media request runs again behind a listening session.
    await page.locator('.cil-levels').click()
    await page.locator('.record-deck[open]').waitFor()
    await page.waitForFunction(() => document.querySelector('.film-light:not([data-playing]) video')?.paused)
    await page.keyboard.press('Escape')
    await playing()
    await page.evaluate(() => scrollTo(0, innerHeight))
    await page.waitForFunction(() => document.querySelector('.film-light:not([data-playing]) video')?.paused)
    if (width === 390)
      assert.equal(
        await page.locator('.hero .standby img').count(),
        1,
        'entering the album should not request the reverse cover',
      )
    await page.evaluate(() => scrollTo(0, 0))
    await playing()
    await page.locator('.hero .standby img.photo-h5').waitFor({ state: 'attached' })
    const next = page.getByRole('button', { name: '下一张封面' })
    if (width === 390) await next.tap()
    else await next.click({ delay: 120 })
    await page.locator('.take-up span', { hasText: '02' }).waitFor()
    assert(await page.locator('.projector-key').isVisible())
    await page.locator('.frame-info').waitFor()
    assert(await video.evaluate((v) => v.paused))
    await play.click()
    await playing()
    await page.locator('.film-return').focus()
    await page.keyboard.press('Enter')
    await page.locator('.frame-info:focus').waitFor()
    await play.click()
    await playing()
    await page.getByRole('button', { name: '关闭背景视频' }).click()
    await play.waitFor()
    assert(await video.evaluate((v) => v.paused))
    if (!native) assert.equal(reads.plane, 1, 'loop and restart reuse the clip')
    else assert((await video.getAttribute('src')).endsWith('paper-plane.mp4'))
    await page.close()
    console.log(width, 'opening, fade, silent loop, scroll, cover selection and stop passed')
  }

  for (const options of [
    { reduced: true },
    { network: { saveData: true } },
    { network: { effectiveType: '3g' } },
    { blocked: true },
  ]) {
    const { page, reads, play, playing } = await visit(390, options)
    await play.waitFor()
    await page.locator('.frame-info').waitFor()
    if (!native || !options.blocked) assert.equal(reads.plane, options.blocked ? 1 : 0)
    if (options.blocked) await page.locator('.hero .standby img').first().waitFor({ state: 'attached' })
    if (options.network) assert.equal(await page.locator('.hero .standby img').count(), 0)
    await play.click()
    await playing()
    if (native) assert(reads.plane >= 1)
    else assert.equal(reads.plane, 1)
    await page.close()
  }
  console.log('Reduced motion, data saver, slow network and blocked autoplay passed')

  // Decode the first print before requesting the projector. A reader
  // choosing another picture during a slow import keeps that choice.
  const staged = { imports: 0, projector: Promise.withResolvers(), photo: Promise.withResolvers() }
  const deferred = await visit(390, { staged })
  await deferred.page.locator('.hero[data-phase=waiting]').waitFor()
  assert.equal(staged.imports, 0)
  assert(await deferred.page.locator('.film-aperture').isHidden())
  staged.photo.resolve()
  await deferred.page.locator('.hero[data-exposed]').waitFor()
  assert.equal(staged.imports, 1)
  assert.equal(await deferred.page.locator('.hero .standby img').count(), 0, 'give the projector priority')
  await deferred.page.getByRole('button', { name: '下一张封面' }).tap()
  await deferred.page.locator('.take-up span', { hasText: '02' }).waitFor()
  staged.projector.resolve()
  await deferred.play.waitFor()
  assert.equal(deferred.reads.plane, 0)
  await deferred.play.click()
  await deferred.playing()
  await deferred.page.close()

  const quiet = await visit(1440, { path: '#/kids', staged, publication: () => ({ ...clip, mode: 'home' }) })
  await quiet.page.locator('.fair-sky').waitFor()
  await quiet.page.waitForLoadState('networkidle')
  assert.equal(staged.imports, 1)
  assert.deepEqual(quiet.reads, { plane: 0, public: 0, metadata: 1 })
  await quiet.page.close()
  console.log('Deferred projector, early photo preference, and deep links without a matching clip passed')

  const focused = await visit(1440)
  await focused.page.locator('.hero[data-phase=ready]:not([data-exposed])').waitFor()
  await focused.page.locator('.projector-key').focus()
  await focused.play.waitFor()
  assert(await focused.page.locator('.projector-key:focus').isVisible())
  await focused.page.close()

  const early = await visit(1440)
  await early.page.locator('.hero[data-phase=ready]:not([data-exposed])').waitFor()
  await early.page.keyboard.press('ArrowRight')
  await early.page.locator('.take-up span', { hasText: '02' }).waitFor()
  await early.play.waitFor()
  assert.equal(early.reads.plane, 0, 'switching during the reveal cancels automatic playback')
  if (native) unavailable = true
  else await early.page.route('**/films/paper-plane.*', (r) => r.fulfill({ status: 503 }), { times: 1 })
  await early.play.click()
  const retry = early.page.getByRole('button', { name: '重新加载背景视频' })
  await retry.waitFor()
  unavailable = false
  await early.page.locator('.frame-info').waitFor()
  await retry.click()
  await early.playing()
  await early.page.close()
  console.log('Early cover change, failed clip and manual retry passed')

  const pending = Promise.withResolvers()
  const { page, reads, playing } = await visit(1440, { publication: () => pending.promise })
  await page.locator('.hero[data-exposed]').waitFor()
  assert.deepEqual(reads, { plane: 0, public: 0, metadata: 1 })
  pending.resolve(clip)
  await playing()
  // Simulate an old blob's late error after a successful source change.
  // The current player has no MediaError and must not start another request.
  const currentSource = await page.locator('.film-light video').evaluate((v) => {
    const src = v.src
    v.dispatchEvent(new Event('error'))
    return src
  })
  await page.waitForFunction(() => document.querySelector('.film-light video')?.currentTime > 0.35)
  assert.equal(await page.locator('.film-light video').getAttribute('src'), currentSource)
  if (native) assert(reads.public >= 1 && !reads.plane && reads.metadata === 1)
  else assert.deepEqual(reads, { plane: 0, public: 1, metadata: 1 })
  clip.mode = 'rooms'
  await page.evaluate(async () => (await import('/src/film.ts')).filmChanged())
  await page.locator('.hero .film-light[data-plane][data-playing]').waitFor()
  if (native) assert(reads.plane >= 1)
  else assert.equal(reads.plane, 1)
  await page.evaluate(() => (location.hash = '#/future'))
  await page.locator('.evening .film-light:not([data-plane])[data-playing]').waitFor()
  await page.evaluate(() => (location.hash = '#/'))
  await page.locator('.hero .film-light[data-plane][data-playing]').waitFor()
  await page.evaluate(() => (location.hash = '#/future'))
  await page.locator('.evening .film-light:not([data-plane])[data-playing]').waitFor()
  if (!native) {
    assert.equal(reads.public, 1, 'keep a rooms-only clip in memory across home visits')
    assert.equal(reads.plane, 1, 'reuse the default plane between room visits')
  }
  const planeLoads = reads.plane
  clip.mode = 'home'
  await page.evaluate(async () => (await import('/src/film.ts')).filmChanged())
  await page.locator('.film-light').waitFor({ state: 'detached' })
  await page.evaluate(() => (location.hash = '#/'))
  await page.locator('.hero[data-exposed] .film-light:not([data-plane])[data-playing]').waitFor()
  assert.equal(reads.plane, planeLoads)
  await page.close()
  assert.deepEqual(errors, [])
  console.log('Late publication, same-origin media and all three publication scopes passed')
} finally {
  await browser?.close()
  await site.close()
}
