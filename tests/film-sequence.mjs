// Local MP4 with a visible frame number on every picture. Exercise the
// actual lazy import, compare every frame, and interrupt both decoders.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium, firefox, webkit } from 'playwright'
import { inspectVideo } from '../supabase/functions/childhood-film/format.ts'

const engine = process.env.FILM_BROWSER || 'chromium'
const folder = mkdtempSync(join(tmpdir(), 'sequence-'))
const film = join(folder, 'counter.mp4')
const server = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir: join(folder, 'vite'),
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
})
const ffmpeg = (...args) =>
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-nostdin',
    '-v',
    'error',
    '-threads',
    '1',
    '-filter_threads',
    '1',
    ...args,
  ])
const marker = 'synthetic-source-title'
let browser
try {
  const marks = Array.from(
    { length: 8 },
    (_, bit) =>
      'drawbox=x=' +
      (64 + 32 * bit) +
      ":y=24:w=32:h=32:t=fill:color=white:enable='bitand(n," +
      (1 << bit) +
      ")'",
  )
  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=640x360:r=24:d=6',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=230:duration=6',
    '-vf',
    ['drawbox=x=64:y=24:w=256:h=32:color=black:t=fill', ...marks].join(','),
    '-c:v',
    'libx264',
    '-crf',
    '21',
    '-threads',
    '2',
    '-g',
    '144',
    '-bf',
    '3',
    '-metadata',
    'title=' + marker,
    film,
  )
  const original = readFileSync(film)
  await server.listen()
  const base = server.resolvedUrls.local[0]
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  const page = await browser.newPage({ serviceWorkers: 'block' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (r) => {
    const url = r.request().url()
    if (url === base)
      return r.fulfill({
        contentType: 'text/html',
        body: '<input type="file"><video muted playsinline></video>',
      })
    if (url.startsWith(base) || url.startsWith('blob:' + base)) return r.continue()
    errors.push('non-local request')
    return r.abort()
  })
  // An explicit export still needs an accurate timeline on a metered
  // network. Merely selecting a file should never import the decoder.
  let requested = 0
  page.on('request', (r) => {
    if (r.url().includes('/src/filmLab/sequence.ts')) requested++
  })
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '3g' } }),
  )
  await page.goto(base)
  await page.locator('input').setInputFiles(film)
  await page.evaluate(async () => {
    const { renderClip } = await import('/src/filmLab/render.ts')
    const { findProfile } = await import('/src/filmLab/clip.ts')
    const player = document.querySelector('video')
    const file = document.querySelector('input').files[0]
    const url = URL.createObjectURL(file)
    player.defaultMuted = player.muted = player.playsInline = true
    player.src = url
    await new Promise((resolve, reject) => {
      player.onloadeddata = resolve
      player.onerror = () => reject(Error('source'))
    })
    const source = {
      file,
      url,
      width: player.videoWidth,
      height: player.videoHeight,
      duration: player.duration,
    }
    const profile = await findProfile(source)
    if (!profile) throw Error('no encoder')
    const submit = VideoEncoder.prototype.encode
    const decode = VideoDecoder.prototype.decode
    let active
    const copy = VideoFrame.prototype.copyTo
    VideoFrame.prototype.copyTo = function (data, options) {
      if (options?.format === 'RGBA') {
        active.buffers.add(data.buffer)
        if (active.mode === 'fallback' && active.written === 8) {
          active.failed = true
          return Promise.reject(new Error('synthetic conversion error'))
        }
      }
      return copy.call(this, data, options)
    }
    VideoDecoder.prototype.decode = function (chunk) {
      active.readers.add(this)
      if (active.mode === 'broken' && active.written >= 8 && !active.failed) {
        active.failed = true
        throw new Error('synthetic decoding error')
      }
      return decode.call(this, chunk)
    }
    VideoEncoder.prototype.encode = function (frame, opts) {
      active.writers.add(this)
      active.written++
      if (active.mode === 'busy' && active.written % 17 === 0) {
        const until = performance.now() + 110
        while (performance.now() < until) {}
      }
      return submit.call(this, frame, opts)
    }
    window.cut = async (mode) => {
      const control = new AbortController()
      const session = (active = {
        mode,
        written: 0,
        writers: new Set(),
        readers: new Set(),
        buffers: new Set(),
        failed: false,
      })
      const position = player.currentTime
      let reason = '',
        file
      const started = performance.now()
      try {
        file = await renderClip(
          player,
          { start: 1, end: 5 },
          profile,
          control.signal,
          (n) => {
            if (mode === 'stop' && n >= 12) control.abort()
            if (mode === 'hide' && n >= 84) {
              Object.defineProperty(document, 'hidden', { configurable: true, value: true })
              document.dispatchEvent(new Event('visibilitychange'))
            }
          },
          mode === 'hide',
          undefined,
          source,
        )
      } catch (e) {
        reason = e.name === 'AbortError' ? e.name : e.message
      }
      const elapsed = Math.round(performance.now() - started)
      delete document.hidden
      const { writers, readers, written, failed } = session
      const closed = (codec) => codec.state === 'closed'
      const finished = [...writers].every(closed)
      const stopped = performance.now()
      // Input.dispose signals the asynchronous sample pumps. Their pending
      // native flush can finish after the next paint, especially during the
      // overlap. Bound shutdown by wall time, and forbid any late encodes.
      while (![...readers].every(closed) && performance.now() - stopped < 1000) {
        await new Promise((resolve) => setTimeout(resolve, 10))
      }
      const shutdown = Math.round(performance.now() - stopped)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      if (file) {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(file)
        link.download = 'cut.' + (file.type === 'video/mp4' ? 'mp4' : 'webm')
        document.body.append(link)
        link.click()
        setTimeout(() => {
          link.remove()
          URL.revokeObjectURL(link.href)
        }, 1000)
      }
      return {
        elapsed,
        shutdown,
        failed,
        written,
        readers: readers.size,
        buffers: session.buffers.size,
        writers: writers.size,
        restored:
          player.paused &&
          Math.abs(player.currentTime - position) < 0.04 &&
          player.src === url &&
          document.querySelectorAll('video').length === 1,
        released: finished && session.written === written && [...writers, ...readers].every(closed),
        reason,
        type: file?.type,
      }
    }
  })
  assert.equal(requested, 0)
  for (const mode of ['busy', 'stop', 'hide', 'fallback', 'broken']) {
    const download = ['busy', 'fallback', 'broken'].includes(mode)
      ? page.waitForEvent('download', { timeout: 30000 })
      : null
    download?.catch(() => {})
    const report = await page.evaluate((which) => window.cut(which), mode)
    const label = JSON.stringify(report)
    console.log(engine, mode, label)
    assert(report.restored && report.released, label)
    assert(report.readers > 0, label)
    assert.equal(requested, 1)
    if (!download) {
      assert(!report.type)
      if (mode === 'stop') assert.equal(report.reason, 'AbortError')
      if (mode === 'hide') {
        assert.match(report.reason, /切到后台/)
        assert.equal(report.readers, 2)
      }
      continue
    }
    assert.equal(report.reason, '')
    const path = await (await download).path()
    const data = readFileSync(path)
    inspectVideo(data, report.type)
    assert(!data.includes(Buffer.from(marker)))
    const raw = ffmpeg(
      '-i',
      path,
      '-vf',
      'crop=256:32:64:24,scale=8:1:flags=area,format=gray',
      '-vsync',
      '0',
      '-f',
      'rawvideo',
      '-',
    )
    const ids = Array.from({ length: raw.length / 8 }, (_, i) =>
      [...raw.subarray(i * 8, (i + 1) * 8)].reduce((id, v, j) => id + (v > 128 ? 1 << j : 0), 0),
    )
    if (mode === 'busy' || mode === 'fallback') {
      if (engine === 'chromium') {
        assert.equal(report.buffers, 1)
        assert.equal(report.failed, mode === 'fallback')
      }
      assert.equal(report.writers, 1)
      assert.deepEqual(
        ids,
        Array.from({ length: 96 }, (_, i) => 24 + i),
      )
    } else {
      assert(report.failed && report.writers === 2)
      assert.equal(ids[0], 24)
      assert(ids.length > 48 && ids.every((f, i) => f >= 24 && f < 120 && (!i || f >= ids[i - 1])))
    }
  }
  assert.deepEqual(readFileSync(film), original)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
  rmSync(folder, { recursive: true, force: true })
}
