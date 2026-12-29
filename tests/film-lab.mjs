// node tests/film-lab.mjs · Chromium, ffmpeg and ffprobe. Local demo only.
// Set FILM_BROWSER to firefox or webkit to exercise another local engine.
// The synthetic source has audio and identifying tags that must not survive.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'
import { createHandler } from '../supabase/functions/childhood-film/handler.ts'

const dir = mkdtempSync(join(tmpdir(), 'film-lab-'))
const ffmpeg = (...args) => execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-loglevel', 'error', ...args])
const probe = (file) =>
  JSON.parse(
    execFileSync(
      process.env.FFPROBE_PATH || 'ffprobe',
      ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file],
      { encoding: 'utf8' },
    ),
  )
const marker = 'private-camera-name'
const limit = 15 * 1024 * 1024

function sample(portrait, large, duration = large ? 6 : 32) {
  const path = join(dir, (large ? 'large' : portrait ? 'portrait' : 'landscape') + duration + '.mp4')
  const raw = portrait ? path + '.raw.mp4' : path
  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    `color=c=red:s=320x180:r=12:d=${duration}`,
    '-f',
    'lavfi',
    '-i',
    `sine=f=220:d=${duration}`,
    '-vf',
    "drawbox=c=lime:t=fill:enable='gte(t,1)',drawbox=c=blue:t=fill:enable='gte(t,3)',drawbox=c=red:t=fill:enable='gte(t,4)'" +
      (portrait ? ',drawbox=x=0:y=0:w=24:h=180:c=white:t=fill' : ''),
    '-threads',
    '1',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    ...(large
      ? [
          '-b:v',
          '24M',
          '-minrate',
          '24M',
          '-maxrate',
          '24M',
          '-bufsize',
          '24M',
          '-x264-params',
          'nal-hrd=cbr',
          '-g',
          '12',
          '-bf',
          '0',
          '-ac',
          '2',
          '-ar',
          '48000',
        ]
      : []),
    '-metadata',
    'title=' + marker,
    '-metadata',
    'location=+12.3456-098.7654/',
    '-movflags',
    'faststart',
    raw,
  )
  // Model a phone's display matrix, with a white strip that should
  // appear along the bottom in every thumbnail and blended frame.
  if (portrait) {
    const version = Number(/version n?(\d+)/.exec(ffmpeg('-version').toString())?.[1])
    const input =
      version < 6 ? ['-i', raw, '-metadata:s:v:0', 'rotate=90'] : ['-display_rotation', '90', '-i', raw]
    ffmpeg(...input, '-c', 'copy', '-movflags', 'faststart', path)
  }
  const meta = probe(path)
  assert.equal(meta.streams.length, 2)
  assert.equal(meta.format.tags.title, marker)
  assert.equal(Number(meta.format.size) > limit, large)
  return path
}

// Run the same validation and readback as the real endpoint, without any
// cloud connection. The sole storage object and all RPC replies are in RAM.
async function accepted(file, type) {
  const origin = 'https://film.example.invalid'
  const saved = globalThis.fetch
  let stored
  const handle = createHandler({
    origin,
    serverKey: 'unit',
    publicKey: 'unit',
    oss: {
      destination: 'unit.invalid',
      async put(_, body) {
        stored = Buffer.from(body)
        return new Response()
      },
      async get() {
        return new Response(stored, { headers: { 'Content-Length': stored.length } })
      },
    },
  })
  try {
    globalThis.fetch = async (url, { body }) => {
      assert(url.startsWith(origin + '/rest/v1/rpc/'))
      if (url.endsWith('childhood_film_save'))
        return Response.json({ draft: JSON.parse(body).p_name, version: crypto.randomUUID(), live: null })
      assert(url.endsWith('cms_is_admin') || url.endsWith('childhood_film_ready'))
      return Response.json(true)
    }
    const response = await handle(
      new Request(origin + '/childhood-film/upload', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer local.only.test',
          'Content-Type': type,
          'Content-Length': file.length,
          'x-film-version': crypto.randomUUID(),
        },
        body: file,
      }),
    )
    assert.equal(response.status, 200)
    assert.deepEqual(stored, file)
  } finally {
    globalThis.fetch = saved
  }
}

async function verify(download, mobile) {
  const ext = mobile ? 'webm' : 'mp4'
  assert.equal(download.suggestedFilename(), 'background.' + ext)
  const path = join(dir, download.suggestedFilename())
  await download.saveAs(path)
  const data = readFileSync(path)
  const { format, streams } = probe(path)
  assert(data.length < limit && !data.includes(marker) && !data.includes('+12.3456'))
  assert.equal(streams.length, 1)
  assert.equal(streams[0].codec_name, mobile ? 'vp8' : 'h264')
  assert.deepEqual([streams[0].width, streams[0].height], mobile ? [180, 320] : [320, 180])
  assert.equal(Number(format.duration), 2.4)
  for (const [seconds, channel] of [
    [0.1, 1],
    [2.1, 2],
  ]) {
    const rgb = ffmpeg(
      '-ss',
      String(seconds),
      '-i',
      path,
      '-frames:v',
      '1',
      '-vf',
      'scale=1:1,format=rgb24',
      '-f',
      'rawvideo',
      '-',
    )
    assert(rgb[channel] > 210, 'expected a green beginning and a blue ending at ' + seconds)
  }
  await accepted(data, 'video/' + ext)
  return data
}

const engine = process.env.FILM_BROWSER || 'chromium'
assert(['chromium', 'firefox', 'webkit'].includes(engine))
async function exerciseStrip(page, dialog, duration, touch) {
  const left = dialog.getByRole('slider', { name: '片段起点' })
  const right = dialog.getByRole('slider', { name: '片段终点' })
  const track = dialog.locator('.film-lab-track')
  const value = async (edge) => Number(await edge.getAttribute('aria-valuenow'))
  await page.waitForFunction(() => document.querySelectorAll('.film-cells canvas[data-ready]').length === 8)
  const frames = await dialog.locator('.film-cells canvas').evaluateAll((tiles) =>
    tiles.map((tile) => {
      const { width, height } = tile
      const ctx = tile.getContext('2d')
      const { data } = ctx.getImageData(width / 2, height / 2, 1, 1)
      const bottom = ctx.getImageData(width / 2, height - 3, 1, 1).data
      return { width, height, red: data[0], green: data[1], white: bottom.every((n) => n > 190) }
    }),
  )
  assert(frames.every((t) => t.width <= 160 && t.height <= 96))
  assert(
    frames.every((t) => t.width > t.height || t.white),
    'portrait thumbnails retain rotation',
  )
  assert(frames.some((t) => t.red > 185) && frames.some((t) => t.green > 185), JSON.stringify(frames))
  assert(
    await page.evaluate(() => {
      const { tileReader, sampled } = window
      return (
        sampled === 8 &&
        tileReader.paused &&
        !tileReader.isConnected &&
        !tileReader.hasAttribute('src') &&
        window.movieUrls.size === 1
      )
    }),
  )

  const session = touch ? await page.context().newCDPSession(page) : null
  async function drag(edge, delta) {
    const handle = await edge.boundingBox()
    const { width } = await track.boundingBox()
    const x = handle.x + handle.width / 2
    const y = handle.y + handle.height / 2
    const to = x + (width * delta) / duration
    const before = await value(edge)
    if (session) {
      const send = (type, p) =>
        session.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x: p, y }],
        })
      await send('touchStart', x)
      for (let i = 1; i <= 6; i++) await send('touchMove', x + ((to - x) * i) / 6)
      await send('touchEnd')
    } else {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(to, y, { steps: 6 })
      await page.mouse.up()
    }
    const after = await value(edge)
    assert(Math.abs(after - before - delta) < 0.16, 'drag ' + [before, delta, after])
  }
  await left.press('Home')
  await right.press('End')
  if (!touch) {
    // A coalesced drag can end without a final move. Retain only down and
    // up for this pass, then exercise normal continuous dragging below.
    await left.evaluate((handle) => {
      const skip = (event) => event.stopPropagation()
      handle.addEventListener('pointermove', skip)
      handle.addEventListener('pointerup', () => handle.removeEventListener('pointermove', skip), {
        once: true,
      })
    })
    await drag(left, 1.1)
    await left.press('Home')
  }
  await drag(left, 1.4)
  await drag(right, -1.7)
  await session?.detach()
  const mark = await value(left)
  await left.press('ArrowRight')
  assert.equal(await value(left), Number((mark + 0.1).toFixed(1)))
  await left.press('End')
  assert.equal(Number(((await value(right)) - (await value(left))).toFixed(1)), 0.1)
  const a = await left.boundingBox()
  const b = await right.boundingBox()
  assert(a.x + a.width <= b.x + 0.1, 'even a single tick has two distinct handles')
  await left.press('Home')
  await right.press('End')
  assert.equal(await value(left), 0)
  assert.equal(await value(right), Math.min(30, duration))
  assert.equal(await page.evaluate(() => window.sampled), 8)
}

// With the range 0.7–4.2, the tail changes from blue to red while the head
// changes from red to green. A static opening still cannot satisfy all of
// these checks, nor can a plain fade through black.
async function verifyBlend(download, mobile) {
  const ext = mobile ? 'webm' : 'mp4'
  const path = join(dir, 'blended.' + ext)
  await download.saveAs(path)
  const bytes = readFileSync(path)
  const { format, streams } = probe(path)
  assert.equal(streams.length, 1)
  assert.equal(streams[0].codec_name, mobile ? 'vp8' : 'h264')
  assert.deepEqual([streams[0].width, streams[0].height], mobile ? [180, 320] : [320, 180])
  assert(!bytes.includes(marker) && !bytes.includes('+12.3456'))
  assert.equal(Number(format.duration), 3)
  const pts = execFileSync(
    process.env.FFPROBE_PATH || 'ffprobe',
    ['-v', 'error', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', path],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n')
    .slice(-12)
    .map((v) => Math.round(Number(v) * 1000))
  assert.deepEqual(
    pts,
    Array.from({ length: 12 }, (_, i) => 2500 + Math.round((i * 1000) / 24)),
  )
  // Preserve the millisecond clock. The blended tail can have twice as
  // many samples per second as the rest of this 12 fps recording.
  const pixels = (crop) =>
    ffmpeg(
      '-i',
      path,
      '-vf',
      'crop=' + crop + ',scale=1:1,format=rgb24',
      '-vsync',
      '0',
      '-enc_time_base',
      '1/1000',
      '-f',
      'rawvideo',
      '-',
    )
  const rgb = pixels('100:100')
  if (mobile)
    assert(
      pixels('72:12:54:302').every((v) => v > 190),
      'the white strip stays at the bottom',
    )
  const loop = rgb.subarray(-36)
  assert(rgb[1] > 185 && loop[2] > 185, 'the body starts green, the blend starts blue')
  assert(loop[15] > 50 && loop[17] > 80, 'blue and red are both visible before the colour changes')
  assert(loop[27] > 16 && loop[28] > 145, 'the tail and the opening both move during the overlap')
  assert(loop[34] > 185, 'the closing frame meets the green opening')
  await accepted(bytes, 'video/' + ext)
}

async function exercise(browser, app, mobile, original) {
  // Playwright WebKit on Linux may return unrelated keyframes for large
  // blob seeks. Exercise the size gate there, then use a seekable long
  // portrait clip to check the VP8 fallback. Its private mode rejects
  // IndexedDB File writes, so use an empty, disposable profile.
  const large = mobile && engine !== 'webkit'
  const file = sample(mobile, large)
  const options = {
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile && engine !== 'firefox',
    hasTouch: mobile,
    serviceWorkers: 'block',
    reducedMotion: mobile ? 'reduce' : 'no-preference',
  }
  const context =
    engine === 'webkit'
      ? await webkit.launchPersistentContext(join(dir, 'profile-' + options.viewport.width), {
          ...options,
          executablePath: process.env.WEBKIT_PATH,
        })
      : await browser.newContext(options)
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', (route) => {
    const req = route.request()
    if ((req.url().startsWith(app) || req.url().startsWith('blob:' + app)) && req.method() === 'GET')
      return route.continue()
    errors.push(req.method() + ' ' + req.url())
    return route.abort()
  })
  await page.addInitScript((mobile) => {
    // Force the native player for playback stalling and timestamp fault injection.
    Object.defineProperty(window, 'VideoDecoder', { configurable: true, value: undefined })
    window.movieUrls = new Set()
    window.sampled = 0
    window.checked = 0
    // A detached WebM reader may never reach loadeddata on mobile
    // WebKit. Capture only the second, newly encoded URL in the DOM.
    document.addEventListener(
      'loadstart',
      ({ target }) => {
        if (
          !(target instanceof HTMLVideoElement) ||
          window.movieUrls.size !== 2 ||
          !document.querySelector('dialog progress')
        )
          return
        if (!target.inert || !target.muted || !window.movieUrls.has(target.src)) return
        window.checked++
        if (window.earlySeek) {
          window.earlySeek = false
          // Firefox can report seeked one paint before the copy is drawable.
          target.addEventListener(
            'seeked',
            () => {
              Object.defineProperty(target, 'readyState', {
                configurable: true,
                get() {
                  window.waitedForPicture = true
                  return 1
                },
              })
              requestAnimationFrame(() => delete target.readyState)
            },
            { once: true },
          )
        }
        if (window.holdCheck) {
          window.holdCheck = false
          target.removeAttribute('src')
          target.load()
        }
      },
      true,
    )
    window.VideoFrame = new Proxy(VideoFrame, {
      construct(Frame, args) {
        const [reader] = args
        if (reader instanceof HTMLVideoElement && reader !== document.querySelector('dialog video')) {
          const preview = document.querySelector('dialog video')
          if (
            !reader.paused ||
            !reader.muted ||
            !reader.inert ||
            reader.src !== preview.src ||
            !reader.src.startsWith('blob:')
          )
            window.invalidSample = true
          if (document.querySelector('dialog progress')) {
            window.blendReader = reader
            if (window.abortBlend) {
              window.abortBlend = false
              queueMicrotask(() => document.querySelector('dialog footer button').click())
            }
          } else {
            window.tileReader = reader
            window.sampled++
            if (window.blockSample) throw new Error('test thumbnail failure')
            if (window.holdSample) reader.onseeked = null
          }
        }
        const frame = Reflect.construct(Frame, args)
        if (window.staleFrames && reader === document.querySelector('dialog video')) {
          window.staleFrames--
          Object.defineProperty(frame, 'timestamp', { value: 90000000 })
        }
        return frame
      },
    })
    const create = URL.createObjectURL.bind(URL)
    const revoke = URL.revokeObjectURL.bind(URL)
    URL.createObjectURL = (blob) => {
      const url = create(blob)
      if (blob.type.startsWith('video/')) window.movieUrls.add(url)
      return url
    }
    URL.revokeObjectURL = (url) => {
      window.movieUrls.delete(url)
      revoke(url)
    }
    if (mobile) {
      const check = VideoEncoder.isConfigSupported.bind(VideoEncoder)
      VideoEncoder.isConfigSupported = (config) =>
        config.codec.startsWith('avc') ? Promise.resolve({ supported: false }) : check(config)
    }
  }, mobile)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const dialog = page.getByRole('dialog', { name: '背景视频' })
  const input = dialog.locator('input[type=file]')
  const video = dialog.locator('video')
  const slider = dialog.getByRole('slider', { name: '预览位置' })
  const save = button('保存草稿')
  const pane = dialog.locator('.film-window')
  const open = button('本机剪辑')
  const render = button('生成静音副本')
  const waitForCopy = async (name, timeout) => {
    const error = dialog.getByRole('alert')
    await button(name).or(error).waitFor({ timeout })
    if (await error.isVisible()) throw Error(await error.innerText())
  }
  const hidden = (value) =>
    page.evaluate((hide) => {
      if (hide) Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      else delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    }, value)
  const crop = async (pattern, expected) => {
    await dialog.getByRole('button', { name: pattern }).click()
    await page.waitForFunction((ratio) => {
      const rect = document.querySelector('.film-window').getBoundingClientRect()
      return Math.abs(rect.width / rect.height - ratio) < 0.01
    }, expected)
  }
  const draft = () =>
    page.evaluate(async () => {
      const db = await (await import('/src/film.ts')).localFilmDB()
      try {
        const data = await db.get('draft', 'film')
        if (!data?.clip) return null
        return Array.from(new Uint8Array(await data.clip.file.arrayBuffer()))
      } finally {
        db.close()
      }
    })
  const fit = async () =>
    assert(
      await dialog.evaluate((el) => {
        const body = el.querySelector('.adm-body')
        return (
          el.scrollWidth <= el.clientWidth &&
          body.scrollWidth <= body.clientWidth &&
          el.getBoundingClientRect().bottom <= innerHeight
        )
      }),
    )
  try {
    await page.goto(app + '#/admin')
    await button('背景视频').click()
    await button('选择背景视频').waitFor()
    if (mobile && !large) {
      await input.setInputFiles(sample(true, true))
      await dialog.getByRole('alert').filter({ hasText: '超过 15 MB' }).waitFor()
      assert(await save.isDisabled())
      await button('取消选择').click()
      await button('选择背景视频').waitFor()
    }
    await input.setInputFiles(file)
    await dialog
      .getByRole('alert')
      .filter({ hasText: large ? '超过 15 MB' : '超过 30 秒' })
      .waitFor()
    await open.waitFor()
    assert(await save.isDisabled())
    assert(await video.evaluate((v) => v.muted && v.disableRemotePlayback && v.disablePictureInPicture))
    if (mobile) assert(await video.evaluate((v) => v.paused))
    else await button('暂停预览').click()
    await button('原幅').click()
    assert.equal(await video.evaluate((v) => getComputedStyle(v).objectFit), 'contain')
    await crop(/手机/, 9 / 16)
    assert.equal(await video.evaluate((v) => getComputedStyle(v).objectFit), 'cover')
    await pane.locator('.film-title').waitFor()
    await crop(/电脑/, 16 / 9)
    assert.equal(await page.evaluate(() => window.sampled), 0)
    await open.click()
    await exerciseStrip(page, dialog, large ? 6 : 32, mobile && engine === 'chromium')
    assert.equal(await page.evaluate(() => !!window.invalidSample), false)
    if (mobile && engine === 'chromium') {
      for (const [width, height] of [
        [320, 568],
        [568, 320],
        [844, 390],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height })
        await fit()
        for (const control of [button('看接缝'), dialog.getByRole('slider', { name: '片段终点' })]) {
          assert(
            await control.evaluate((el) => {
              const bounds = el.getBoundingClientRect()
              return (
                bounds.height >= 42 &&
                el.contains(
                  document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2),
                )
              )
            }),
          )
        }
      }
      assert.equal(await page.evaluate(() => window.sampled), 8)
    }
    if (!mobile) {
      const end = dialog.getByLabel('结束秒数')
      const start = dialog.getByLabel('开始秒数')
      await start.fill('0')
      await start.press('Enter')
      await end.fill('60')
      await end.press('Enter')
      assert.equal(await end.inputValue(), '30.0')
    }
    await slider.fill('1.3')
    await button('设为起点').click()
    await slider.fill('3.0')
    await button('设为终点').click()
    await page.waitForFunction(() => {
      const v = document.querySelector('dialog video')
      return v.paused && !v.seeking && v.currentTime < 3 && v.currentTime > 2.94
    })
    // The fixture switches from lime to blue at exactly three seconds.
    // A terminal handle must display the included side of that cut.
    if (engine === 'chromium')
      assert(
        await video.evaluate((v) => {
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 2
          const ctx = canvas.getContext('2d')
          ctx.drawImage(v, 0, 0, 2, 2)
          return ctx.getImageData(0, 0, 1, 1).data[1] > 200
        }),
        'end mark preview crossed into the following shot',
      )
    await button('设为终点').click()
    assert.equal(await dialog.getByLabel('结束秒数').inputValue(), '3.0')
    await slider.fill('3.7')
    await button('设为终点').click()
    await input.setInputFiles({ name: 'other.txt', mimeType: 'text/plain', buffer: Buffer.from('text') })
    await dialog.getByRole('alert').filter({ hasText: '当前选片未变' }).waitFor()
    assert.equal(await dialog.getByLabel('开始秒数').inputValue(), '1.3')
    assert.equal(await dialog.getByLabel('结束秒数').inputValue(), '3.7')
    await fit()
    await button('看接缝').click()
    await page.waitForFunction(() => {
      const v = document.querySelector('dialog video')
      return v.muted && !v.paused && v.currentTime >= 2.69 && v.currentTime < 3.7
    })
    await page.waitForFunction(() => {
      const v = document.querySelector('dialog video')
      return v.muted && !v.paused && v.currentTime >= 1.29 && v.currentTime < 2.1
    })
    await button('暂停预览').click()
    await slider.fill('0')
    await button('静音试播').click()
    await page.waitForFunction(() => {
      const v = document.querySelector('dialog video')
      return !v.paused && v.currentTime >= 1.3 && v.currentTime < 2
    })
    if (engine === 'chromium' && !mobile) {
      // The first request can fail offline. Retry the same in-memory cut.
      await page.route('**/src/filmLab/render.ts*', (route) => route.abort('internetdisconnected'), {
        times: 1,
      })
      await render.click()
      await dialog.getByRole('alert').filter({ hasText: '检查网络' }).waitFor()
      assert.equal(await dialog.getByLabel('开始秒数').inputValue(), '1.3')
      assert.equal(await dialog.getByLabel('结束秒数').inputValue(), '3.7')
      assert.equal(await draft(), null)
      // Stop is available before the lazily loaded encoder arrives.
      const { promise, resolve } = Promise.withResolvers()
      await page.route(
        '**/src/filmLab/render.ts*',
        async (route) => {
          await promise
          await route.continue()
        },
        { times: 1 },
      )
      try {
        await render.click()
        assert(await button('停止生成').evaluate((el) => el === document.activeElement))
        await button('停止生成').click()
        await render.waitFor({ timeout: 5000 })
        assert.equal(await draft(), null)
        await render.click()
        await hidden(true)
        await dialog.getByRole('alert').filter({ hasText: '切到后台' }).waitFor({ timeout: 5000 })
        await hidden(false)
        assert.equal(await draft(), null)
      } finally {
        resolve()
      }
    }
    await render.click()
    // A frame-accurate reader can finish the whole cut while paused.
    // Cancel only once generation is underway, on either reading path.
    await page.waitForFunction(() => {
      const bar = document.querySelector('dialog progress')
      return bar && bar.value > 0 && bar.value < 95
    })
    if (mobile) await button('停止生成').click()
    else await page.keyboard.press('Escape')
    await render.waitFor()
    await page.waitForFunction(() => window.movieUrls.size === 1)
    assert.equal(await draft(), null)
    if (engine === 'chromium' && mobile) {
      // A decoder stuck on the wrong picture must still be refused.
      await page.evaluate(() => {
        window.staleFrames = Infinity
      })
      await render.click()
      await dialog.getByRole('alert').filter({ hasText: '准确定位' }).waitFor()
      assert.equal(await draft(), null)
      assert.equal(await dialog.getByRole('link', { name: '下载副本' }).count(), 0)
    }
    if (engine === 'chromium' && !mobile) {
      // Hiding the tab also cancels the copy and restores the old playhead.
      const position = await video.evaluate((v) => v.currentTime)
      await render.click()
      await page.waitForFunction(() => !document.querySelector('dialog video').paused)
      await hidden(true)
      await dialog.getByRole('alert').filter({ hasText: '切到后台' }).waitFor()
      await hidden(false)
      assert(await video.evaluate((v, t) => v.paused && Math.abs(v.currentTime - t) < 0.05, position))
      assert.equal(await draft(), null)
      // Model a decoder returning an unrelated future keyframe on seek.
      await video.evaluate((v) => {
        const frame = v.requestVideoFrameCallback.bind(v)
        v.requestVideoFrameCallback = (callback) =>
          frame((t, m) => callback(t, { ...m, mediaTime: m.mediaTime + 10 }))
      })
      await render.click()
      await dialog.getByRole('alert').filter({ hasText: '准确定位' }).waitFor()
      assert.equal(await draft(), null)
      assert.equal(await dialog.getByRole('link', { name: '下载副本' }).count(), 0)
      // Discard one bad timestamp. Simulate a busy compositor skipping
      // callbacks, then verify that the export slows only the reader.
      await video.evaluate((v) => {
        delete v.requestVideoFrameCallback
        const frame = v.requestVideoFrameCallback.bind(v)
        let count = 0
        v.requestVideoFrameCallback = (callback) => {
          if (v.playbackRate < 0.75) {
            window.slowRead = true
            delete v.requestVideoFrameCallback
          }
          return frame((t, m) =>
            callback(t, {
              ...m,
              mediaTime: count++ ? m.mediaTime : m.mediaTime + 10,
              presentedFrames: m.presentedFrames * 2,
            }),
          )
        }
      })
    }
    if (engine === 'chromium') {
      // WebKit can expose the previous source picture for two repaints.
      await page.evaluate(() => {
        window.staleFrames = 2
        window.earlySeek = true
      })
    }
    await render.click()
    await dialog.getByRole('progressbar').waitFor()
    await waitForCopy('恢复原片', 25000)
    if (engine === 'chromium')
      assert(await page.evaluate(() => !window.staleFrames && window.waitedForPicture))
    const link = dialog.getByRole('link', { name: '下载副本' })
    await link.waitFor()
    assert.equal(await page.evaluate(() => window.checked), 1)
    if (engine === 'chromium' && !mobile)
      assert(await video.evaluate((v) => window.slowRead && v.playbackRate === 1))
    assert.equal(await draft(), null)
    assert(await save.isEnabled())
    assert(await video.evaluate((v) => Math.abs(v.duration - 2.4) < 0.04))
    if (!mobile) await button('暂停预览').click()
    await slider.fill('0')
    await slider.fill('2.1')
    await page.waitForFunction(() => {
      const v = document.querySelector('dialog video')
      return v.paused && !v.seeking && Math.abs(v.currentTime - 2.1) < 0.04
    })
    await fit()
    const download = page.waitForEvent('download')
    await link.click()
    const bytes = await verify(await download, mobile)
    const copyUrl = await link.getAttribute('href')
    if (engine === 'chromium') {
      await input.setInputFiles({ name: 'bad.mp4', mimeType: 'video/mp4', buffer: Buffer.from('broken') })
      await dialog.getByRole('alert').filter({ hasText: '当前选片未变' }).waitFor()
      assert.equal(await link.getAttribute('href'), copyUrl)
      assert.equal(await video.evaluate((v) => v.src), copyUrl)
      assert.equal(await page.evaluate(() => window.movieUrls.size), 1)
      assert(await save.isEnabled())
    }
    await button('刷新视频').click()
    await dialog.getByText(/已刷新，本机选片/).waitFor()
    assert.equal(await link.getAttribute('href'), copyUrl)
    assert.equal(await video.evaluate((v) => v.src), copyUrl)
    if (mobile) {
      if (engine === 'chromium') {
        // Storage restrictions must leave the unsaved, downloadable copy intact.
        await page.evaluate(() => {
          const put = IDBObjectStore.prototype.put
          IDBObjectStore.prototype.put = function (...args) {
            if (this.name !== 'draft') return put.apply(this, args)
            IDBObjectStore.prototype.put = put
            throw new DOMException('blocked', 'QuotaExceededError')
          }
        })
        await save.click()
        await dialog.getByRole('alert').filter({ hasText: '本机草稿未保存' }).waitFor()
        await page.waitForFunction(() => {
          const error = document.querySelector('dialog [role=alert]')
          return (
            error.getBoundingClientRect().bottom <=
            document.querySelector('dialog footer').getBoundingClientRect().top
          )
        })
        assert.equal(await draft(), null)
        assert(await link.isVisible())
        assert(await save.isEnabled())
      }
      await save.click()
      await dialog.locator('input[type=checkbox]:enabled').waitFor()
      assert.deepEqual(Buffer.from(await draft()), bytes)
      assert(await dialog.getByText(/已去掉声音与拍摄信息/).isVisible())
      assert(await button('发布背景').isDisabled())
    } else {
      await page.evaluate(() => {
        window.blockSample = true
      })
      await button('返回剪辑').click()
      await dialog.locator('button.adm-primary:enabled').waitFor()
      await dialog.locator('[aria-label="预览位置"]:focus').waitFor()
      assert(await render.isEnabled())
      assert(await video.evaluate((v) => v.duration > 30))
      assert.equal(await dialog.getByLabel('开始秒数').inputValue(), '1.3')
      assert.equal(await dialog.getByLabel('结束秒数').inputValue(), '3.7')
      assert(!(await dialog.getByRole('switch', { name: '柔和衔接' }).isChecked()))
      await page.waitForFunction(() => window.sampled === 9 && !window.tileReader.hasAttribute('src'))
      assert.equal(await dialog.locator('.film-cells canvas[data-ready]').count(), 0)
      await dialog.getByRole('slider', { name: '片段终点' }).press('ArrowLeft')
      assert(await render.isEnabled(), 'a missing contact sheet does not disable editing')
      if (engine === 'chromium') {
        // Simulate a decoder blocked on its second seek. Both leaving trim
        // mode and starting an export should immediately unload the reader.
        await button('返回原片').click()
        await page.evaluate(() => {
          window.blockSample = false
          window.holdSample = true
        })
        for (const count of [10, 11]) {
          await open.click()
          await page.waitForFunction(
            (n) => window.sampled === n && window.tileReader.hasAttribute('src'),
            count,
          )
          if (count === 10) {
            await button('返回原片').click()
            await page.waitForFunction(() => !window.tileReader.hasAttribute('src'))
          }
        }
        await hidden(true)
        await page.waitForFunction(() => !window.tileReader.hasAttribute('src'))
        await hidden(false)
        await page.waitForFunction(() => window.sampled === 12 && window.tileReader.hasAttribute('src'))
        assert.equal(await dialog.locator('.film-cells canvas[data-ready]').count(), 2)
      }
      await render.click()
      await page.waitForFunction(
        () => document.querySelector('dialog progress') && !document.querySelector('dialog video').paused,
      )
      assert(await page.evaluate(() => !window.tileReader.hasAttribute('src')))
    }
    await button('关闭').click()
    await page.waitForFunction(() => window.movieUrls.size === 0)
    const prior = await draft()
    await page.evaluate(() => {
      window.blockSample = window.holdSample = false
    })
    await button('背景视频').click()
    await dialog.locator('.film-workspace').waitFor()
    await input.setInputFiles(file)
    await open.click()
    const switcher = dialog.getByRole('switch', { name: '柔和衔接' })
    const start = dialog.getByLabel('开始秒数')
    const end = dialog.getByLabel('结束秒数')
    assert(!(await switcher.isChecked()))
    await start.fill('0.7')
    await start.press('Enter')
    await end.fill('4.2')
    await end.press('Enter')
    await switcher.click()
    await end.fill('3.6')
    await end.press('Enter')
    assert(await switcher.isDisabled())
    assert(!(await switcher.isChecked()))
    await end.fill('4.2')
    await end.press('Enter')
    await switcher.click()
    await dialog.getByText('成片 3.0 秒').waitFor()
    if (mobile && engine === 'chromium') {
      await page.evaluate(() => {
        window.holdCheck = true
      })
      await button('生成并试看').click()
      await page.waitForFunction(() => document.querySelector('dialog progress')?.value === 98)
      await button('停止生成').click()
      await dialog.getByText('已停止剪辑，原片未变。').waitFor()
      assert.equal(await link.count(), 0)
      assert(await switcher.isChecked())
      assert(await page.evaluate(() => window.movieUrls.size === 1 && !window.blendReader.isConnected))
      assert.deepEqual(await draft(), prior)
    }
    if (!mobile && engine === 'chromium') {
      await page.evaluate(() => {
        window.abortBlend = true
      })
      await button('生成并看接缝').click()
      await dialog.getByText('已停止剪辑，原片未变。').waitFor()
      assert(
        await page.evaluate(
          () =>
            !window.blendReader.isConnected &&
            !window.blendReader.hasAttribute('src') &&
            window.movieUrls.size === 1,
        ),
      )
      assert.deepEqual(await draft(), prior)
    }
    await video.evaluate((v) => {
      const original = v.src
      let positioned = false
      const seeked = () => {
        if (v.src !== original) positioned = true
      }
      v.addEventListener('seeked', seeked)
      v.addEventListener('playing', function started() {
        if (v.src === original) return
        window.reviewStart = v.currentTime
        window.reviewAfterSeek = positioned && !v.seeking
        v.removeEventListener('seeked', seeked)
        v.removeEventListener('playing', started)
      })
    })
    await button(mobile ? '生成并试看' : '生成并看接缝').click()
    await waitForCopy('返回剪辑', 35000)
    await link.waitFor()
    assert.equal(await page.evaluate(() => window.checked), mobile && engine === 'chromium' ? 3 : 2)
    assert(
      await page.evaluate(
        () =>
          !window.blendReader.isConnected &&
          !window.blendReader.hasAttribute('src') &&
          window.movieUrls.size === 1,
      ),
    )
    assert.equal(await link.getAttribute('href'), await video.evaluate((v) => v.src))
    assert(await video.evaluate((v) => v.muted && Math.abs(v.duration - 3) < 0.01))
    await page.waitForFunction(() => Number.isFinite(window.reviewStart))
    const from = await page.evaluate(() => window.reviewStart)
    if (!mobile) assert(await page.evaluate(() => window.reviewAfterSeek), 'seam review waits for seeked')
    assert(Math.abs(from - (mobile ? 0 : 2)) < 0.4, 'review starts at the requested point, got ' + from)
    await button('看接缝').click()
    await page.waitForFunction(() => {
      const v = document.querySelector('dialog video')
      return v.muted && !v.paused && v.currentTime >= 2
    })
    const blend = page.waitForEvent('download')
    await link.click()
    await verifyBlend(await blend, mobile)
    assert.deepEqual(await draft(), prior)
    await button('返回剪辑').click()
    await switcher.waitFor()
    assert(await switcher.isChecked())
    assert.equal(await start.inputValue(), '0.7')
    assert.equal(await end.inputValue(), '4.2')
    await button('返回原片').click()
    await button('关闭').click()
    await page.waitForFunction(() => window.movieUrls.size === 0)
    await page.evaluate(() => {
      Object.defineProperty(window, 'VideoEncoder', { value: undefined })
    })
    await button('背景视频').click()
    await dialog.locator('.film-workspace').waitFor()
    const upload = { name: 'camera.MP4', mimeType: 'application/octet-stream', buffer: original }
    if (engine === 'chromium' && !mobile) {
      // A local decoder may stop between metadata and the first picture.
      // The file must remain ineligible until it is selected and read again.
      await page.clock.install()
      await page.evaluate(() => {
        document.addEventListener(
          'loadeddata',
          (event) => {
            event.stopImmediatePropagation()
            window.firstFrameWithheld = true
          },
          { once: true, capture: true },
        )
      })
      await input.setInputFiles(upload)
      await page.waitForFunction(() => window.firstFrameWithheld)
      await page.clock.fastForward(21000)
      await dialog.getByRole('alert').filter({ hasText: '读取超时' }).waitFor()
      assert(await save.isDisabled())
      assert.deepEqual(await draft(), prior)
    }
    await input.setInputFiles(upload)
    await dialog.getByText(/不支持生成副本/).waitFor()
    assert(await save.isEnabled())
    assert.equal(await save.getAttribute('aria-describedby'), 'film-original-note')
    const privacy = dialog.getByText('直接保存会保留原声与拍摄信息。')
    assert(
      await privacy.evaluate((note) => {
        const bounds = note.getBoundingClientRect()
        return document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2) === note
      }),
    )
    assert.equal(await open.count(), 0)
    assert.equal(await input.inputValue(), '')
    const firstUrl = await video.evaluate((v) => v.src)
    await input.setInputFiles(upload)
    await page.waitForFunction((url) => {
      const v = document.querySelector('dialog video')
      return v.src !== url && v.readyState >= 2 && !window.movieUrls.has(url)
    }, firstUrl)
    assert.deepEqual(await draft(), prior)
    await save.click()
    await dialog.locator('input[type=checkbox]:enabled').waitFor()
    assert.deepEqual(Buffer.from(await draft()), original, 'direct save retains the exact original')
    assert.equal(await dialog.getByText(/已去掉声音与拍摄信息/).count(), 0)
    assert(await button('发布背景').isDisabled())
    await button('关闭').click()
    await page.waitForFunction(() => window.movieUrls.size === 0)
    assert.equal(await page.evaluate(() => !!window.invalidSample), false)
    assert.deepEqual(errors, [])
    console.log(
      engine,
      mobile
        ? large
          ? '390 · large portrait → WebM'
          : '390 · size gate + long portrait → WebM'
        : '1440 · long landscape → MP4',
      'passed',
    )
  } catch (e) {
    console.error({ errors, dialog: await dialog.textContent({ timeout: 300 }).catch(() => null) })
    throw e
  } finally {
    await context.close()
  }
}

let browser, server
try {
  server = await createServer({
    mode: 'test',
    envDir: false,
    logLevel: 'error',
    cacheDir: join(dir, 'vite'),
    server: { host: '127.0.0.1', port: 0, hmr: false, fs: { allow: [process.cwd(), dir] } },
  })
  await server.listen()
  browser =
    engine === 'webkit'
      ? null
      : engine === 'firefox'
        ? await firefox.launch()
        : await chromium.launch({
            executablePath:
              process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
          })
  const original = readFileSync(sample(false, false, 2))
  await accepted(original, 'video/mp4')
  for (const mobile of [false, true]) await exercise(browser, server.resolvedUrls.local[0], mobile, original)
} finally {
  await browser?.close()
  await server?.close()
  rmSync(dir, { recursive: true, force: true })
}
