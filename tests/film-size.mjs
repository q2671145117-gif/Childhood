// Local lab. Render the same synthetic source twice and verify the actual
// container and pictures, including a 90° phone rotation and WebM fallback.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { inspectVideo } from '../supabase/functions/childhood-film/format.ts'

const dir = mkdtempSync(join(tmpdir(), 'film-size-'))
const ffmpeg = (...args) =>
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-loglevel', 'error', '-threads', '1', ...args])
const studio = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir: join(dir, 'vite'),
  logLevel: 'silent',
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
const source = join(dir, 'colour.mp4')
const portrait = join(dir, 'turn.mp4')
const size = Number(process.env.CUT_SECONDS || 4)
const marker = 'private label'
let browser
try {
  ffmpeg(
    '-f',
    'lavfi',
    '-i',
    'testsrc2=s=1280x720:r=24:d=31',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=390:duration=31',
    '-c:v',
    'libx264',
    '-threads',
    '2',
    '-preset',
    'ultrafast',
    '-crf',
    '29',
    '-g',
    '24',
    '-metadata',
    'title=' + marker,
    source,
  )
  const version = Number(/version n?(\d+)/.exec(ffmpeg('-version').toString())?.[1])
  const turn =
    version < 6 ? ['-i', source, '-metadata:s:v:0', 'rotate=90'] : ['-display_rotation', '90', '-i', source]
  ffmpeg(...turn, '-c', 'copy', portrait)
  const phone = JSON.parse(
    execFileSync(
      process.env.FFPROBE_PATH || 'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v',
        '-show_entries',
        'stream_side_data=rotation',
        '-of',
        'json',
        portrait,
      ],
      { encoding: 'utf8' },
    ),
  )
  assert.equal(phone.streams[0]?.side_data_list?.[0]?.rotation, 90, 'fixture must contain the display matrix')
  await studio.listen()
  const origin = studio.resolvedUrls.local[0]
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const tall of [false, true]) {
    const page = await browser.newPage({
      viewport: tall ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: tall,
      hasTouch: tall,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(15000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (r) => {
      const url = r.request().url()
      if (r.request().method() === 'GET' && (url.startsWith(origin) || url.startsWith('blob:' + origin)))
        return r.continue()
      errors.push('unexpected request')
      return r.abort()
    })
    await page.addInitScript((fallback) => {
      // Force both native-reader branches here. The independent sequential
      // decoder has its own corruption, timing and size fixtures.
      Object.defineProperty(window, 'VideoDecoder', { configurable: true, value: undefined })
      const check = VideoEncoder.isConfigSupported.bind(VideoEncoder)
      VideoEncoder.isConfigSupported = (c) =>
        (fallback && c.codec.startsWith('avc')) || (window.rejectSmall && c.width < 1280)
          ? Promise.resolve({ supported: false })
          : check(c)
    }, tall)
    await page.goto(origin + '#/admin')
    const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
    const dialog = page.locator('dialog.film-studio')
    await button('背景视频').click()
    await button('选择背景视频').waitFor()
    await dialog.locator('input[type=file]').setInputFiles(tall ? portrait : source)
    await button('本机剪辑').click()
    const primary = button('生成静音副本')
    const end = dialog.getByLabel('结束秒数')
    const info = dialog.locator('.film-cut-info')
    const small = button(/^轻量/)
    const clear = button(/^清晰/)
    assert.equal(await clear.getAttribute('aria-pressed'), 'true')
    for (const [seconds, h] of [
      [30, 360],
      [24, 432],
      [15.5, 432],
    ]) {
      await end.fill(String(seconds))
      await end.press('Enter')
      await small.click()
      assert((await info.innerText()).includes(String(h)))
    }
    const blend = dialog.getByRole('switch', { name: '柔和衔接' })
    await blend.click()
    assert((await info.innerText()).includes('540'))
    await blend.click()
    await end.fill(String(size))
    await end.press('Enter')
    if (!tall) {
      await page.evaluate(() => {
        window.rejectSmall = true
      })
      await primary.click()
      await dialog.getByRole('alert').filter({ hasText: '轻量副本' }).waitFor()
      assert.equal(await end.inputValue(), size.toFixed(1))
      await page.evaluate(() => {
        window.rejectSmall = false
      })
      if (size >= 1) {
        // Stop during the first paused read, before the decoder has
        // returned its picture. Neither exit may expose a partial copy.
        const video = dialog.locator('video')
        for (const hide of [false, true]) {
          const position = await video.evaluate((v, background) => {
            v.onseeking = () => {
              if (!v.paused || !document.querySelector('dialog progress') || !v.currentTime) return
              v.onseeking = null
              if (background) {
                Object.defineProperty(document, 'hidden', { configurable: true, value: true })
                document.dispatchEvent(new Event('visibilitychange'))
              } else document.querySelector('dialog footer button').click()
            }
            return v.currentTime
          }, hide)
          await primary.click()
          if (hide) await dialog.getByRole('alert').filter({ hasText: '切到后台' }).waitFor()
          else await dialog.getByText('已停止剪辑，原片未变。').waitFor()
          await primary.waitFor()
          assert(
            await video.evaluate((v, t) => {
              delete document.hidden
              document.dispatchEvent(new Event('visibilitychange'))
              return !v.onseeking && v.paused && Math.abs(v.currentTime - t) < 0.05 && v.playbackRate === 1
            }, position),
          )
          assert.equal(await dialog.getByRole('link', { name: '下载副本' }).count(), 0)
        }
      }
    }
    const amounts = []
    for (const [i, choice] of [clear, small].entries()) {
      await choice.click()
      const guess = await choice.innerText()
      assert.equal(await choice.getAttribute('aria-pressed'), 'true')
      assert.equal(
        await dialog.evaluate(
          (d) => d.querySelector('.adm-body').scrollWidth <= d.querySelector('.adm-body').clientWidth,
        ),
        true,
      )
      // Lose the picture clock after one good step. Playback must resume
      // from the accepted frame, without an unverified or duplicated sample.
      const loseClock = !tall && i === 1 && size >= 1
      const missingClock = tall && i === 1 && size >= 1
      if (missingClock)
        await dialog.locator('video').evaluate((v) => {
          // A decoder with no usable picture timestamps can still supply
          // a synchronous delivery notice for each paused seek. The fourth
          // notice repeats its predecessor and must not count as a sample.
          const Native = window.VideoFrame
          window.VideoFrame = new Proxy(Native, {
            construct(Frame, args) {
              const frame = Reflect.construct(Frame, args)
              if (args[0] === v && v.paused) Object.defineProperty(frame, 'timestamp', { value: 1 })
              return frame
            },
          })
          const request = v.requestVideoFrameCallback.bind(v)
          let seen = 0
          v.requestVideoFrameCallback = (callback) => {
            if (seen >= 4 || !v.paused || v.playbackRate !== 1 || !document.querySelector('dialog progress'))
              return request(callback)
            v.addEventListener(
              'seeked',
              () =>
                callback(performance.now(), {
                  mediaTime: v.currentTime,
                  presentedFrames: Math.min(++seen, 3),
                }),
              { once: true },
            )
            return 0
          }
          v.play = () => {
            window.VideoFrame = Native
            delete v.play
            delete v.requestVideoFrameCallback
            window.resumed = [v.currentTime, v.playbackRate, seen]
            return v.play()
          }
        })
      if (loseClock)
        await dialog.locator('video').evaluate((v) => {
          window.VideoFrame = new Proxy(VideoFrame, {
            construct(Frame, args) {
              const frame = Reflect.construct(Frame, args)
              if (
                args[0] === v &&
                v.paused &&
                v.currentTime > 0.07 &&
                document.querySelector('dialog progress')
              ) {
                window.VideoFrame = Frame
                Object.defineProperty(frame, 'timestamp', { value: 0 })
                v.play = () => {
                  delete v.play
                  window.resumed = [v.currentTime, v.playbackRate]
                  return v.play()
                }
              }
              return frame
            },
          })
        })
      await primary.click()
      const link = dialog.getByRole('link', { name: '下载副本' })
      const alarm = dialog.getByRole('alert')
      await link.or(alarm).waitFor({ timeout: 110000 + size * 4000 })
      if (await alarm.isVisible()) throw Error(await alarm.innerText())
      if (loseClock) {
        const [time, rate] = await page.evaluate(() => window.resumed || [])
        assert(time > 0.03 && time < 0.07 && rate === 0.75, 'resume from the last verified picture')
      }
      if (missingClock) {
        const [time, rate, count] = await page.evaluate(() => window.resumed || [])
        assert.equal(count, 4)
        assert(Math.abs(time - 0.125) < 0.003 && rate === 0.75, 'discard a stale presentation')
      }
      const saving = page.waitForEvent('download')
      await link.click()
      const path = await (await saving).path()
      const body = readFileSync(path)
      assert(!body.includes(Buffer.from(marker)))
      inspectVideo(body, tall ? 'video/webm' : 'video/mp4')
      const { streams, format } = JSON.parse(
        execFileSync(
          process.env.FFPROBE_PATH || 'ffprobe',
          ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path],
          { encoding: 'utf8' },
        ),
      )
      assert.equal(streams.length, 1)
      const { width, height, codec_name } = streams[0]
      const short = !i ? 720 : size <= 15 ? 540 : size <= 24 ? 432 : 360
      const long = (short * 16) / 9
      assert.deepEqual([width, height, codec_name], tall ? [short, long, 'vp8'] : [long, short, 'h264'])
      assert(Math.abs(Number(format.duration) - size) < 0.06)
      ffmpeg('-xerror', '-i', path, '-f', 'null', '-')
      amounts.push(body.length)
      console.log(tall ? 'phone' : 'desk', width, height, guess, body.length, 'B', format.duration, 's')
      if (!i) {
        await button('返回剪辑').click()
        await dialog.locator('button.adm-primary:enabled').waitFor()
        assert.equal(await end.inputValue(), size.toFixed(1))
      }
    }
    assert(amounts[0] > amounts[1], amounts.join(' vs '))
    await button('恢复原片').click()
    await button('本机剪辑').waitFor()
    assert(await button('保存草稿').isDisabled())
    await button('关闭').click()
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser?.close()
  await studio.close()
  rmSync(dir, { recursive: true, force: true })
}
