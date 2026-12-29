// Local colour-coordinate video only. Test the visible cut and decoded
// product independently; no production URLs, keys, storage or user media.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'
import { chromium, webkit, firefox } from 'playwright'

const engine = process.env.FILM_BROWSER || 'chromium'
const folder = mkdtempSync(join(tmpdir(), 'framing-'))
const film = join(folder, 'corners.mp4')
const portrait = join(folder, 'portrait.mp4')
const ffmpeg = (...args) =>
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-v', 'error', '-threads', '1', ...args], {
    maxBuffer: 18 << 20,
  })
const site = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir: join(folder, 'vite'),
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
})
const marker = 'source-only'
const point = (xs, p) => Math.round(xs * p)
const samples = [
  [0.5, 0.5],
  [0.07, 0.15],
  [0.91, 0.86],
  [0.32, 0.83],
  [0.75, 0.31],
]
function pixels(file, frame, width, height) {
  const data = ffmpeg(
    '-i',
    file,
    '-vf',
    'select=eq(n\\,' + frame + ')',
    '-vframes',
    '1',
    '-pix_fmt',
    'rgb24',
    '-f',
    'rawvideo',
    '-',
  )
  assert.equal(data.length, width * height * 3)
  return samples.map(([x, y]) => {
    const index = (point(height, y) * width + point(width, x)) * 3
    return [...data.subarray(index, index + 3)]
  })
}
function approx(expected, actual, stage, tolerance = 12, channels = 2) {
  for (let i = 0; i < expected.length; i++)
    for (let j = 0; j < channels; j++) {
      assert(
        Math.abs(actual[i][j] - expected[i][j]) <= tolerance,
        stage + ' sample ' + i + ' expected ' + expected[i] + ' got ' + actual[i],
      )
    }
}

let browser
async function check(vertical) {
  const size = vertical ? { width: 390, height: 844 } : { width: 1440, height: 900 }
  const page = await browser.newPage({
    viewport: size,
    hasTouch: vertical,
    isMobile: vertical && engine !== 'firefox',
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  })
  const root = site.resolvedUrls.local[0]
  page.setDefaultTimeout(22000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (url.startsWith(root) || url.startsWith('blob:') || url.startsWith('data:')) return route.continue()
    errors.push('external call')
    return route.abort()
  })
  const get = (q) => page.locator(q)
  const b = (name) => page.getByRole('button', { name, exact: true })
  const video = get('dialog.film-studio video')
  const frame = get('.frame-board')
  const editor = get('dialog.frame-room')
  const open = get('.film-frame-key')
  const image = async (stage) => {
    if (process.env.CHECK_ART)
      await page.screenshot({
        path: join(process.env.CHECK_ART, 'framing-' + engine + '-' + size.width + '-' + stage + '.jpg'),
        quality: 95,
      })
  }
  const layout = async () => {
    await frame.waitFor()
    assert(
      await editor.evaluate((el) => {
        const area = el.querySelector('.adm-body')
        const bounds = el.getBoundingClientRect()
        const box = el.querySelector('.frame-board').getBoundingClientRect()
        return (
          box.width > 60 &&
          box.height > 60 &&
          bounds.left >= 0 &&
          bounds.top >= 0 &&
          bounds.bottom <= innerHeight + 1 &&
          bounds.right <= innerWidth + 1 &&
          area.scrollWidth <= area.clientWidth + 1
        )
      }),
    )
  }
  try {
    const input = vertical ? portrait : film
    const initial = readFileSync(input)
    await page.goto(root + '#/admin')
    await b('背景视频').click()
    await b('选择背景视频').waitFor()
    await get('.film-studio input[type=file]').setInputFiles(input)
    await b('本机剪辑').click()
    await b('原幅').click()
    const basis = await video.evaluate((v) => [v.videoWidth, v.videoHeight])
    assert.deepEqual(basis, vertical ? [360, 640] : [640, 360])
    const player = await video.elementHandle()
    await open.click()
    await layout()
    assert.equal(await get('dialog video').count(), 1)
    const shared = b('双屏可见区')
    assert.equal(await shared.getAttribute('aria-pressed'), 'false')
    const checkField = async (w, h) => {
      const full = await get('.frame-guides').boundingBox()
      const box = await get('.frame-overlap span').boundingBox()
      assert(Math.abs(box.width - full.width * w) < 1 && Math.abs(box.height - full.height * h) < 1)
      assert(Math.abs(box.x + box.width / 2 - full.x - full.width / 2) < 1)
      assert(Math.abs(box.y + box.height / 2 - full.y - full.height / 2) < 1)
    }
    await shared.click()
    await checkField(1, 1) // Home matte keeps a 16:9 clip intact on a 9:16 screen and vice versa.
    const square = get('.frame-formats button').nth(2)
    await square.click()
    await checkField(9 / 16, 9 / 16)
    if (vertical) {
      for (const [width, height] of [
        [320, 568],
        [844, 390],
        [568, 320],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height })
        await layout()
        await image('turn-' + width)
      }
    }
    // Pinch the still, then cancel the entire operation. The source,
    // both edit points and the original video element must be untouched.
    if (vertical && engine === 'chromium') {
      const c = await page.context().newCDPSession(page)
      const r = await frame.boundingBox()
      const pair = (d) =>
        [-1, 1].map((dir, k) => ({ id: k + 1, x: r.x + r.width * 0.5 + d * dir, y: r.y + r.height * 0.53 }))
      for (const [type, touchPoints] of [
        ['touchStart', pair(12)],
        ['touchMove', pair(23)],
        ['touchEnd', []],
      ])
        await c.send('Input.dispatchTouchEvent', { type, touchPoints })
      await c.detach()
      await page.waitForFunction(() => +document.querySelector('.frame-zoom input').value > 1.5)
    }
    await page.keyboard.press('Escape')
    await editor.waitFor({ state: 'detached' })
    await get('.film-cut').waitFor()
    assert.equal(await open.getAttribute('data-changed'), null)
    await open.click()
    await layout()
    await square.click()
    await get('.frame-zoom input').fill('1.25')
    const rect = await frame.boundingBox()
    const cx = rect.x + rect.width / 2,
      cy = rect.y + rect.height / 2
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(vertical ? cx : rect.x + rect.width - 2, vertical ? rect.y + rect.height - 2 : cy, {
      steps: 5,
    })
    await page.mouse.up()
    await frame.focus()
    await page.keyboard.press(vertical ? 'ArrowLeft' : 'ArrowUp')
    await image('working')
    // Compare the source coordinate colours with the two previews first.
    const references = await frame.evaluate((button, samples) => {
      const take = (canvas, region) => {
        const ctx = canvas.getContext('2d')
        return samples.map(([x, y]) =>
          [
            ...ctx.getImageData(
              Math.round(region.x + x * region.w),
              Math.round(region.y + y * region.h),
              1,
              1,
            ).data,
          ].slice(0, 3),
        )
      }
      const full = button.querySelector('canvas')
      const crop = button.querySelector('.frame-guides').getBoundingClientRect(),
        r = button.getBoundingClientRect()
      const box = {
        x: ((crop.x - r.x) * full.width) / r.width,
        y: ((crop.y - r.y) * full.height) / r.height,
        w: (crop.width * full.width) / r.width,
        h: (crop.height * full.height) / r.height,
      }
      return {
        box,
        expected: take(full, box),
        monitors: Array.from(document.querySelectorAll('.frame-examples canvas'), (v) => {
          const side = Math.min(v.width, v.height),
            delta = side / Math.max(v.width, v.height) / 2
          const onSource = { ...box }
          if (v.width > v.height) {
            onSource.y += box.h * (0.5 - delta)
            onSource.h *= delta * 2
          } else {
            onSource.x += box.w * (0.5 - delta)
            onSource.w *= delta * 2
          }
          return [take(full, onSource), take(v, { x: 0, y: 0, w: v.width, h: v.height })]
        }),
      }
    }, samples)
    assert(Math.abs(references.box.w - 288) < 1 && Math.abs(references.box.h - 288) < 1)
    assert(Math.abs(references.box[vertical ? 'y' : 'x'] - 352) < 2, JSON.stringify(references.box))
    for (const [expected, seen] of references.monitors) approx(expected, seen, 'miniatures', 6)
    await b('应用取景').click()
    await editor.waitFor({ state: 'detached' })
    await get('.film-gate[data-cropped]').waitFor()
    assert(await player.evaluate((v) => v.isConnected && v.paused))
    assert.equal(await get('.film-studio video').count(), 1)
    const gate = await get('.film-gate').boundingBox()
    const source = await video.boundingBox()
    const fw = source.width / basis[0],
      fh = source.height / basis[1]
    assert(Math.abs(fw - fh) < 0.002)
    assert(Math.abs(source.x + (references.box.x + 144) * fw - gate.x - gate.width * 0.5) < 1.1)
    assert(Math.abs(source.y + (references.box.y + 144) * fh - gate.y - gate.height * 0.5) < 1.1)
    await b('双屏').click()
    await get('.film-reflection').waitFor()
    const twin = await page.evaluate(async (samples) => {
      const canvas = document.querySelector('.film-reflection')
      if (canvas.width !== 288 || canvas.height !== 288) return []
      return samples.map(([x, y]) =>
        [...canvas.getContext('2d').getImageData(Math.round(x * 288), Math.round(y * 288), 1, 1).data].slice(
          0,
          3,
        ),
      )
    }, samples)
    assert.equal(twin.length, samples.length)
    approx(references.expected, twin, 'dual screen', 9)
    await image('monitors')
    if (vertical) await page.getByRole('switch', { name: '柔和衔接' }).check()
    await b('生成静音副本').click()
    const link = get('.film-studio a[download]')
    await link.waitFor({ timeout: 70000 })
    const event = page.waitForEvent('download')
    await link.click()
    const path = join(folder, 'cut-' + size.width + '.video')
    await (await event).saveAs(path)
    const result = JSON.parse(
      execFileSync(process.env.FFPROBE_PATH || 'ffprobe', [
        '-v',
        'error',
        '-show_format',
        '-show_streams',
        '-of',
        'json',
        path,
      ]),
    )
    assert.equal(result.streams.length, 1)
    const output = result.streams[0]
    assert.equal(output.codec_type, 'video')
    assert.deepEqual([output.width, output.height], [288, 288])
    assert(!JSON.stringify(result).includes(marker))
    const seconds = Number(result.format.duration)
    assert(Math.abs(seconds - (vertical ? 3.5 : 4)) < 0.08)
    const movie0 = pixels(path, 0, 288, 288)
    approx(references.expected, movie0, 'first frame', 14)
    const end =
      Number(
        execFileSync(process.env.FFPROBE_PATH || 'ffprobe', [
          '-v',
          'error',
          '-select_streams',
          'v',
          '-count_frames',
          '-show_entries',
          'stream=nb_read_frames',
          '-of',
          'csv=p=0',
          path,
        ]),
      ) - 1
    approx(references.expected, pixels(path, end, 288, 288), 'last frame', 14)
    if (vertical) approx(movie0, pixels(path, end, 288, 288), 'overlap', 15, 3)
    assert.deepEqual(readFileSync(input), initial)
    await b('返回剪辑').click()
    await get('.film-gate[data-cropped]').waitFor()
    await open.click()
    assert.equal(await get('.frame-zoom input').inputValue(), '1.25')
    await b('恢复原构图').click()
    await b('应用取景').click()
    await editor.waitFor({ state: 'detached' })
    assert.equal(await get('.film-gate[data-cropped]').count(), 0)
    assert.equal(await open.getAttribute('data-changed'), null)
    // Set independent positions on the first and last frames. Both directions
    // must have the same spatial scale, including rotated phone footage.
    await open.click()
    await square.click()
    await get('.frame-zoom input').fill('1.25')
    const setPosition = async (which, edge) => {
      await b(which).click()
      await get('.frame-board:enabled').waitFor()
      const rect = await frame.boundingBox()
      await frame.click({
        position: {
          x: rect.width * (vertical ? 0.5 : edge),
          y: rect.height * (vertical ? edge : 0.5),
        },
      })
      const secs = await video.evaluate((v) => v.currentTime)
      assert(Math.abs(secs - (which === '开头' ? 0 : 3.959)) < 0.04)
    }
    await setPosition('开头', 0.99)
    await setPosition('结尾', 0.01)
    await get('.frame-path').waitFor()
    await layout()
    await image('pan')
    assert.equal(await shared.getAttribute('aria-pressed'), 'false')
    await shared.click()
    await checkField(9 / 16, 9 / 16)
    await b('试看整段').click()
    await b('暂停试看').waitFor()
    await page.waitForFunction(() => {
      const v = document.querySelector('.film-studio video')
      return !v.paused && !v.seeking && v.currentTime >= 0.06 && v.currentTime < 3.75
    })
    await b('暂停试看').click()
    const shuttle = page.getByLabel('取景试看位置')
    await shuttle.fill('1.98')
    await page.waitForFunction(() => {
      const video = document.querySelector('.film-studio video')
      const field = document.querySelector('.frame-board').getBoundingClientRect()
      const box = document.querySelector('.frame-guides').getBoundingClientRect()
      return (
        video.paused &&
        !video.seeking &&
        Math.abs(box.x + box.width / 2 - field.x - field.width / 2) < 2.6 &&
        Math.abs(box.y + box.height / 2 - field.y - field.height / 2) < 2.6
      )
    })
    await layout()
    await image('check')
    await checkField(9 / 16, 9 / 16)
    await shared.click()
    assert.equal(await get('.frame-overlap').count(), 0)
    assert.equal(await get('dialog video').count(), 1)
    await b('从选段开头试看').click()
    await b('暂停试看').waitFor()
    if (vertical) await page.keyboard.press('Escape')
    else await b('返回取景').click()
    await get('.frame-path').waitFor()
    await page.waitForFunction(() => {
      const player = document.querySelector('.film-studio video')
      return player.paused && !player.seeking && Math.abs(player.currentTime - 3.959) < 0.04
    })
    assert.equal(await b('结尾').getAttribute('aria-pressed'), 'true')
    if (vertical) {
      await b('往返运镜').click()
      await get('.frame-board:enabled').waitFor()
      assert.equal(await b('中点').getAttribute('aria-pressed'), 'true')
      assert(Math.abs((await video.evaluate((v) => v.currentTime)) - 1.98) < 0.03)
      await page.setViewportSize({ width: 320, height: 568 })
      await layout()
      await image('return')
      await page.setViewportSize(size)
    }
    await b('应用运镜').click()
    await editor.waitFor({ state: 'detached' })
    await b('原幅').click()
    assert.equal(await get('dialog video').count(), 1)
    const crease = page.getByRole('switch', { name: '柔和衔接' })
    await crease.setChecked(vertical)
    // Shifting the clip in time keeps the aperture and re-times the path.
    const changeTime = async (label, value) => {
      const input = page.getByLabel(label, { exact: true })
      await input.fill(value)
      await input.press('Enter')
    }
    await changeTime('开始秒数', '0.5')
    await changeTime('结束秒数', '3.5')
    const smooth = (t) => t * t * (3 - 2 * t)
    const pan = (seconds) => {
      const t = Math.min(1, Math.max(0, (seconds - 0.5) / 2.959))
      return smooth(vertical ? 1 - Math.abs(2 * t - 1) : t)
    }
    const red = (seconds) =>
      20 + (200 * (vertical ? 144 + 352 * pan(seconds) : 496 - 352 * pan(seconds))) / 640
    for (const at of [0.5, 1.98, 3.458]) {
      await video.evaluate((v, t) => {
        v.pause()
        v.currentTime = t
      }, at)
      await page.waitForFunction(() => !document.querySelector('.film-studio video').seeking)
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
      const rect = await video.boundingBox(),
        window = await get('.film-gate').boundingBox()
      const axis = vertical ? 'y' : 'x',
        side = vertical ? 'height' : 'width'
      const centre = ((window[axis] + window[side] * 0.5 - rect[axis]) * 640) / rect[side]
      assert(Math.abs(centre - (496 - 352 * pan(at))) < 2.6, 'aperture at ' + at + ': ' + centre)
      await b('双屏').click()
      await get('.film-reflection').waitFor()
      await page.waitForFunction((target) => {
        const c = document.querySelector('.film-reflection')
        return Math.abs(c.getContext('2d').getImageData(144, 144, 1, 1).data[0] - target) < 10
      }, red(at))
      await b('原幅').click()
    }
    await open.click()
    await get('.frame-path').waitFor()
    assert.equal(await b('往返运镜').getAttribute('aria-pressed'), String(vertical))
    await b('固定').click()
    assert.equal(await get('.frame-path').count(), 0)
    await b('取消取景').click()
    await editor.waitFor({ state: 'detached' })
    await page.waitForFunction(() => {
      const v = document.querySelector('.film-studio video')
      return !v.seeking && Math.abs(v.currentTime - 3.458) < 0.06
    })
    await b('生成静音副本').click()
    await link.waitFor({ timeout: 70000 })
    const ready = page.waitForEvent('download')
    await link.click()
    const movie = join(folder, 'pan-' + size.width + '.video')
    await (await ready).saveAs(movie)
    const times = JSON.parse(
      execFileSync(process.env.FFPROBE_PATH || 'ffprobe', [
        '-v',
        'error',
        '-select_streams',
        'v',
        '-show_frames',
        '-show_entries',
        'frame=best_effort_timestamp_time',
        '-of',
        'json',
        movie,
      ]),
    ).frames.map((frame) => Number(frame.best_effort_timestamp_time))
    const centres = ffmpeg(
      '-i',
      movie,
      '-vf',
      'crop=4:4:142:142',
      '-vsync',
      '0',
      '-pix_fmt',
      'rgb24',
      '-f',
      'rawvideo',
      '-',
    )
    assert.equal(times.length * 4 * 4 * 3, centres.length)
    assert(times.length > 23)
    // The clip carries X,Y coordinates in red and green. Sample every
    // decoded frame, also checking both sides of the 12-frame blend.
    for (let i = 0; i < times.length; i++) {
      const t = times[i]
      let expected = red(0.5 + t)
      if (vertical) {
        expected = red(1 + t)
        if (t >= 2) {
          const alpha = smooth((t - 2) / 0.5)
          expected += alpha * (red(0.5 + (t - 2)) - expected)
        }
      }
      const actual = centres[i * 48]
      assert(
        Math.abs(actual - expected) < 15,
        'pan ' + i + ' at ' + t + 's expected ' + expected + ' got ' + actual,
      )
      assert(Math.abs(centres[i * 48 + 1] - 120) < 15, 'stationary axis')
    }
    assert.deepEqual(readFileSync(input), initial)
    console.log(
      engine,
      vertical ? 'rotated, round trip and blended' : 'horizontal',
      times.length,
      'decoded pan frames passed',
    )
    assert.deepEqual(errors, [])
    console.log(
      engine,
      basis.join('x'),
      '=> 288x288,',
      end + 1,
      'frames,',
      seconds,
      's, crop / dual / silent export / restore passed',
    )
  } catch (err) {
    await image('error')
    console.log(
      'frame',
      engine,
      vertical,
      errors,
      await get('.film-studio [role=alert],.frame-room [role=alert]').allInnerTexts(),
    )
    throw err
  } finally {
    await page.close()
  }
}

try {
  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    'color=s=640x360:r=24:d=4,format=gbrp,geq=r=20+200*X/W:g=20+200*Y/H:b=40+100*N/96,format=yuv420p',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=330:duration=4',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-threads',
    '1',
    '-crf',
    '14',
    '-g',
    '24',
    '-metadata',
    'title=' + marker,
    film,
  )
  const version = Number(/version n?(\d+)/.exec(ffmpeg('-version').toString())?.[1])
  const turn =
    version < 6 ? ['-i', film, '-metadata:s:v:0', 'rotate=90'] : ['-display_rotation', '90', '-i', film]
  ffmpeg(...turn, '-c', 'copy', portrait)
  await site.listen()
  browser = await { chromium, webkit, firefox }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
          args: [
            '--disable-background-networking',
            '--disable-component-update',
            '--disable-sync',
            '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
          ],
        }
      : {},
  )
  await check(false)
  await check(true)
} finally {
  await browser?.close()
  await site.close()
  rmSync(folder, { recursive: true, force: true })
}
