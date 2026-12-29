// Only the landscape drawings and demo archive are used. Validate the actual
// downloads, including the join between two turns of the camera.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'
import { inspectVideo } from '../supabase/functions/childhood-film/format.ts'

const engine = process.env.PLANE_BROWSER || 'chromium'
const site = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'error',
  cacheDir: 'node_modules/.vite-living-card-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
async function checkFile(file, portrait) {
  const path = await file.path()
  assert.match(file.suggestedFilename(), /^小小的镜头·十秒海风\.(mp4|webm)$/)
  const bytes = await readFile(path)
  assert(bytes.length < 15 * 1024 * 1024)
  inspectVideo(bytes, file.suggestedFilename().endsWith('.mp4') ? 'video/mp4' : 'video/webm')
  const { streams, format } = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], {
      encoding: 'utf8',
    }),
  )
  assert.equal(streams.length, 1)
  const [{ width, height, codec_name }] = streams
  assert(['h264', 'vp8'].includes(codec_name))
  assert.equal(+format.duration, 10)
  assert.equal(width / height, portrait ? 32 / 49 : 47 / 34)
  assert(Math.min(width, height) >= 680)
  const pixels = 160 * 128
  const decoded = execFileSync(
    'ffmpeg',
    [
      '-threads',
      '1',
      '-v',
      'error',
      '-i',
      path,
      '-vf',
      'scale=160:128',
      '-pix_fmt',
      'gray',
      '-vsync',
      'passthrough',
      '-f',
      'rawvideo',
      '-',
    ],
    { maxBuffer: 12 * 1024 * 1024 },
  )
  assert.equal(decoded.length, 240 * pixels)
  const diff = (prev, next) => {
    let total = 0
    for (let i = 0; i < pixels; i++)
      total += Math.abs(decoded[prev * pixels + i] - decoded[next * pixels + i])
    return total / pixels
  }
  const changes = Array.from({ length: 239 }, (_, i) => diff(i, i + 1)).sort((a, b) => a - b)
  const cut = diff(239, 0)
  assert(changes[119] > 0.02 && diff(0, 60) > 1, 'A moving scene must develop')
  assert(cut < Math.max(1.5, changes[237] * 1.9), 'Visible jump at the loop boundary')
  console.log(
    engine,
    width,
    height,
    codec_name,
    '240 frames, join',
    cut.toFixed(2),
    'peak',
    changes.at(-1).toFixed(2),
  )
  await file.delete()
}

async function check(browser, width, height, omitEncoder) {
  const root = site.resolvedUrls.local[0]
  const p = await browser.newPage({
    viewport: { width, height },
    locale: 'zh-CN',
    hasTouch: width < 900,
    isMobile: width < 900 && engine !== 'firefox',
    reducedMotion: width < 390 ? 'reduce' : 'no-preference',
  })
  p.setDefaultTimeout(14000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (r.method() !== 'GET' || !(r.url().startsWith(root) || /^(data|blob):/.test(r.url())))
      errors.push('unexpected network activity')
  })
  await p.addInitScript((omit) => {
    if (omit) Object.defineProperty(window, 'VideoEncoder', { value: undefined })
    window.sensitiveSources = []
    window.generated = new Set()
    const make = URL.createObjectURL,
      free = URL.revokeObjectURL
    URL.createObjectURL = (object) => {
      const u = make.call(URL, object)
      if (object.type?.startsWith('video/')) window.generated.add(u)
      return u
    }
    URL.revokeObjectURL = (u) => {
      window.generated.delete(u)
      free.call(URL, u)
    }
    const draw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (src, ...rest) {
      if (
        window.cardOnly &&
        !this.canvas.isConnected &&
        !(src instanceof HTMLCanvasElement) &&
        !(src instanceof HTMLImageElement && src.src.includes('/railway/art/'))
      )
        window.sensitiveSources.push(src.nodeName || typeof src)
      return draw.call(this, src, ...rest)
    }
  }, omitEncoder)
  const get = (s) => p.locator(s)
  const act = get('.post-save')
  const motion = get('.card-motion-key')
  const paper = get('.card-paper')
  const cue = get('.card-cue')
  try {
    await p.goto(root + '#/dates/train')
    await p.getByRole('button', { name: '看窗外', exact: true }).click()
    await get('.train-camera-key').click()
    await get('.post-shutter:enabled').waitFor()
    if (width < height) await get('.card-keys button:last-child').click()
    await get('.post-shutter:enabled').click()
    await paper.waitFor()
    await p.evaluate(() => {
      window.cardOnly = true
    })
    const png = () =>
      get('.card-paper canvas:first-child').evaluate((c) => c.toDataURL('image/webp', 0.1).slice(-800))
    const before = await png()
    await motion.click()
    await get('.card-moving').waitFor()
    await p.waitForFunction(() => {
      const counter = document.querySelector('.card-moving')
      const ctx = counter.getContext('2d')
      const pixel = ctx.getImageData(counter.width / 2, counter.height * 0.35, 24, 12).data
      const sum = pixel.reduce((n, v) => n + v, 0)
      if (sum > 0 && !window.initial) window.initial = sum
      return sum && window.initial !== sum
    })
    if (omitEncoder) {
      assert.match(await cue.innerText(), /保存为图片/)
      assert.match(await act.innerText(), /保存明信片/)
    } else {
      await act.click()
      await p.waitForFunction(
        () => Number(document.querySelector('.card-progress')?.getAttribute('aria-valuenow')) > 0,
        null,
        {
          timeout: 35000,
        },
      )
      await act.click()
      await p.waitForFunction(() => /停止生成/.test(document.querySelector('.card-cue').textContent))
      assert.equal(await p.evaluate(() => window.generated.size), 0)
      await act.click()
      await p.waitForFunction(
        () => /下载|重新生成|明信片/.test(document.querySelector('.post-save').innerText),
        null,
        { timeout: 140000 },
      )
      assert.match(await act.innerText(), /下载/)
      const download = p.waitForEvent('download')
      await act.click()
      await checkFile(await download, height > width)
      await paper.focus()
      await p.keyboard.press('ArrowLeft')
      await p.waitForFunction(() => window.generated.size === 0)
      assert.match(await act.innerText(), /生成短片/)
    }
    await get('.card-moving').evaluate((el) => el.dispatchEvent(new Event('contextlost')))
    await get('.card-moving').waitFor({ state: 'detached' })
    assert.equal(await png(), before, 'Motion must not overwrite the full paper print')
    await motion.click()
    if (!omitEncoder) await act.click()
    await p.getByRole('button', { name: '回到车窗', exact: true }).click()
    await get('.postcard').waitFor({ state: 'detached' })
    assert.deepEqual(await p.evaluate(() => window.sensitiveSources), [])
    assert.equal(await p.evaluate(() => window.generated.size), 0)
    assert.deepEqual(errors, [])
  } finally {
    await p.close()
  }
}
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
  await check(browser, 320, 568, true)
  await check(browser, 390, 844, false)
  await check(browser, 1440, 900, false)
} finally {
  await browser?.close()
  await site.close()
}
