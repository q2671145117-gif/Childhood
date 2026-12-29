// Local film metadata and the bundled paper plane only. Hold real HTTP bodies
// open so a stop has to reach the server, even after the headers have arrived.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const reel = readFileSync('public/films/paper-plane.webm')
const clip = () => ({ name: crypto.randomUUID() + '.webm', mode: 'all', intensity: 70 })
let published = clip()
const transfers = []
const cacheDir = mkdtempSync(join(tmpdir(), 'film-cancel-'))
const site = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'film-cancel-fixture',
      enforce: 'pre',
      resolveId(source, importer) {
        if (source === './cloud/environment' && importer?.endsWith('/src/film.ts')) return '\0film-cancel'
      },
      load(id) {
        if (id === '\0film-cancel')
          return "export const cloud={url:location.origin,key:'sb_publishable_offline_fixture'}"
      },
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url === '/rest/v1/rpc/childhood_public_film') {
            res.setHeader('Content-Type', 'application/json')
            return res.end(JSON.stringify(published))
          }
          if (
            req.url !== '/functions/v1/childhood-film/media/' + published?.name &&
            req.url !== '/films/paper-plane.webm'
          )
            return next()
          transfers.push(res)
          res.writeHead(200, {
            'Content-Type': 'video/webm',
            'Content-Length': reel.length,
            'Cache-Control': 'no-store',
          })
          if (transfers.length === 2) res.end(reel)
          else res.write(reel.subarray(0, 2048))
        })
      },
    },
  ],
})
let browser
try {
  await site.listen()
  const home = site.resolvedUrls.local[0]
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  const page = await browser.newPage({ reducedMotion: 'no-preference', serviceWorkers: 'block' })
  page.setDefaultTimeout(16000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) =>
    route.request().url().startsWith(home) ? route.continue() : route.abort(),
  )
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      value: Object.assign(new EventTarget(), { effectiveType: '4g', downlink: 9, saveData: false }),
    })
    const load = window.fetch
    window.signals = []
    window.fetch = async (url, init) => {
      const response = await load(url, init)
      if (!String(url).includes('/childhood-film/media/') && !String(url).endsWith('films/paper-plane.webm'))
        return response
      window.signals.push(init.signal)
      // Let the obsolete second read resolve after a third has started.
      if (window.signals.length === 2) {
        const blob = await response.blob()
        response.blob = () =>
          new Promise((resolve) => {
            window.finishLate = () => resolve(blob)
          })
      }
      return response
    }
    const create = URL.createObjectURL
    const revoke = URL.revokeObjectURL
    window.clips = new Set()
    URL.createObjectURL = (blob) => {
      const url = create(blob)
      if (blob.type === 'video/webm') window.clips.add(url)
      return url
    }
    URL.revokeObjectURL = (url) => {
      window.clips.delete(url)
      revoke(url)
    }
  })
  const connection = (changes) =>
    page.evaluate((changes) => {
      Object.assign(navigator.connection, changes)
      navigator.connection.dispatchEvent(new Event('change'))
    }, changes)
  const started = (count) => page.waitForFunction((n) => window.signals.length >= n, count)
  const cancelled = async (response) => {
    if (!response.destroyed) await once(response, 'close', { signal: AbortSignal.timeout(4000) })
    assert(!response.writableEnded)
  }
  const refresh = () => page.evaluate(() => window.dispatchEvent(new Event('childhood-in-light-63-film')))
  const stop = page.getByRole('button', { name: '关闭背景视频' })
  const play = page.getByRole('button', { name: '播放背景视频' })
  const playing = () =>
    page.waitForFunction(() => {
      const video = document.querySelector('.film-light[data-playing] video')
      return video && !video.paused && video.currentTime > 0
    })
  await page.goto(home + '#/teacher/passage')
  await started(1)
  await stop.click()
  await play.waitFor()
  assert(await page.evaluate(() => window.signals[0].aborted))
  await cancelled(transfers[0])

  await play.click()
  await page.waitForFunction(() => !!window.finishLate)
  await stop.click()
  await play.click()
  await started(3)
  await page.evaluate(() => window.finishLate())
  await connection({ effectiveType: '3g', saveData: true })
  await page.evaluate(() => {
    location.hash = '#/kids/passage'
  })
  await page.locator('.gallery.children .passage-print[aria-current]').waitFor()
  await page.locator('.film-key[aria-busy=true]').waitFor()
  assert.deepEqual(await page.evaluate(() => window.signals.map((s) => s.aborted)), [true, true, false])
  assert.equal(await page.evaluate(() => window.clips.size), 0)
  transfers[2].end(reel.subarray(2048))
  await playing()
  const video = page.locator('.film-light video')
  const source = await video.getAttribute('src')
  assert.match(source, /^blob:/)
  await stop.click()
  await play.click()
  await playing()
  assert.equal(await video.getAttribute('src'), source)
  assert.deepEqual(await page.evaluate(() => [...window.clips]), [source])
  assert.equal(transfers.length, 3)

  // A manual opt-in stays with that clip. A new automatic transfer obeys
  // connection changes and can start again once the connection recovers.
  await connection({ effectiveType: '4g', saveData: false })
  published = { ...clip(), mode: 'rooms' }
  await refresh()
  await started(4)
  assert.equal(await page.evaluate(() => window.clips.size), 0)
  for (const restricted of [{ effectiveType: '3g' }, { saveData: true }]) {
    const count = transfers.length
    await connection(restricted)
    await play.waitFor()
    await cancelled(transfers[count - 1])
    await connection({ effectiveType: '4g', saveData: false })
    await started(count + 1)
  }

  // Both the rooms-only clip and the home short can be pending. A stop in
  // either room must close both, but simply travelling should preserve them.
  await page.evaluate(() => {
    location.hash = '#/'
  })
  await started(7)
  assert.deepEqual(await page.evaluate(() => window.signals.slice(5).map((s) => s.aborted)), [false, false])
  await stop.click()
  await Promise.all([cancelled(transfers[5]), cancelled(transfers[6])])
  await page.evaluate(() => {
    location.hash = '#/kids/passage'
  })
  await play.click()
  await started(8)
  published = null
  await refresh()
  await cancelled(transfers[7])
  await page.locator('.film-key').waitFor({ state: 'detached' })
  assert.equal(transfers.length, 8)
  // A browser which rejects the container entirely can still watch the
  // bundled MP4 without ever transferring the custom WebM, even on 4G.
  published = clip()
  await page.addInitScript(() => {
    const native = HTMLMediaElement.prototype.canPlayType
    HTMLMediaElement.prototype.canPlayType = function (type) {
      return type.startsWith('video/webm') ? '' : native.call(this, type)
    }
  })
  await page.goto('about:blank')
  await page.goto(home + '#/')
  await page.locator('.hero .film-light[data-plane][data-playing]').waitFor()
  await playing()
  assert.equal(transfers.length, 8)
  await page.goto(home + '#/kids/passage')
  await page.locator('.gallery.children .passage-print[aria-current]').waitFor()
  assert.equal(await page.locator('.film-key').count(), 0)
  assert.equal(transfers.length, 8)
  assert.deepEqual(errors, [])
  console.log('Background film stops, concurrent reads, reuse, slow network and withdrawal OK')
} finally {
  for (const transfer of transfers) transfer.destroy()
  await browser?.close()
  await site.close()
  rmSync(cacheDir, { recursive: true, force: true })
}
