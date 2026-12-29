// Exercise the isolated reply service with a fictional note and the real
// worker, encoder, player and download. Never read a visitor photograph.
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
  cacheDir: 'node_modules/.vite-letter-flight-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
async function checkFile(file, portrait) {
  const path = await file.path()
  assert.match(file.suggestedFilename(), /^小小的镜头·愿风替你记得·[横竖]版\.(mp4|webm)$/)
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
  assert.equal(+format.duration, 14)
  assert.equal(width / height, portrait ? 9 / 16 : 16 / 9)
  assert(Math.min(width, height) >= 540)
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
  assert.equal(decoded.length, 336 * pixels)
  const diff = (prev, next) => {
    let total = 0
    for (let i = 0; i < pixels; i++)
      total += Math.abs(decoded[prev * pixels + i] - decoded[next * pixels + i])
    return total / pixels
  }
  assert(diff(52, 320) > 21, 'The letter must fully depart')
  assert(diff(117, 154) > 8, 'Two different folds')
  assert(diff(205, 244) > 1, 'The sunlit sea must move')
  for (let i = 0; i < 335; i++) assert(diff(i, i + 1) < 36, 'No hard cuts')
  console.log(engine, width, height, codec_name, '336 frames · 14 s ·', bytes.length, 'bytes')
  await file.delete()
}
async function check(browser, width, height, omitEncoder) {
  const root = site.resolvedUrls.local[0]
  const p = await browser.newPage({
    viewport: { width, height },
    locale: 'zh-CN',
    hasTouch: width < 900,
    isMobile: width < 900 && engine !== 'firefox',
    reducedMotion: 'reduce',
  })
  p.setDefaultTimeout(14000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  let overture = 0
  p.on('request', (r) => {
    if (r.url().includes('/parcel/overture')) overture++
    if (r.method() !== 'GET' || !(r.url().startsWith(root) || /^(data|blob):/.test(r.url())))
      errors.push('unexpected network activity')
  })
  await p.addInitScript((omit) => {
    if (omit) Object.defineProperty(window, 'VideoEncoder', { value: undefined })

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
  }, omitEncoder)

  const field = p.locator('.mail-lines')
  const film = p.locator('.mail-altitude .mail-cinema')
  const generate = p.locator('.letter-cut .mail-cinema')
  const loaded = p.locator('.letter-perf[data-preview=ready]')
  const letter = '小秘密：放学后，向日葵在门口等我。'
  const over = () =>
    p.waitForFunction(
      () =>
        document.querySelector('.letter-cut .mail-cinema')?.textContent.match(/下载|重新生成|重新取景/) ||
        document.querySelector('.letter-cut p')?.textContent.includes('此浏览器'),
      null,
      { timeout: 160000 },
    )
  try {
    await p.goto(root + '#/future')
    await p.locator('.envelope').click()
    await p.locator('.write-back').click()
    await field.fill(letter)
    await p.locator('.mail-tin .mail-launch').click()
    await p.locator('.mail-altitude').waitFor()
    assert.equal(overture, 0, 'extra assets for exporting a flight are opt-in')
    if (
      omitEncoder ||
      !(await p.evaluate(() => window.VideoEncoder && window.VideoFrame && !!window.Worker))
    ) {
      assert.equal(await film.count(), 0)
      await p.locator('.mail-exit').click()
      assert.equal(await field.inputValue(), letter)
      return
    }
    await film.click()
    await loaded.waitFor()
    const aspect = () => p.locator('.letter-gate button[aria-pressed=true]').textContent()
    assert.equal(await aspect(), width > height ? '横屏' : '竖屏')
    for (let i = 0; i < 2; i++) {
      await p.locator('.letter-gate button[aria-pressed=false]').click()
      await loaded.waitFor()
      assert(
        await loaded.evaluate(
          (el) => el.getBoundingClientRect().height > 100 && el.getBoundingClientRect().bottom < innerHeight,
        ),
      )
    }
    await p.locator('.letter-perf canvas').dispatchEvent('contextlost')
    await p.getByRole('button', { name: '重新取景' }).click()
    await loaded.waitFor()
    await generate.click()
    await p.waitForFunction(
      () =>
        document.querySelector('.letter-cut progress')?.value > 1 ||
        document.querySelector('.letter-cut p')?.textContent.includes('此浏览器'),
      null,
      { timeout: 35000 },
    )
    if (!(await p.locator('.letter-cut progress').count())) {
      assert.notEqual(engine, 'chromium')
      return
    }
    assert(await p.locator('.letter-gate button').first().isDisabled())
    await generate.click()
    await p.waitForFunction(() => document.querySelector('.letter-cut p')?.textContent.includes('已停止'))
    assert.equal(await p.evaluate(() => window.generated.size), 0)
    await generate.click()
    await p.locator('.letter-cut progress').waitFor()
    await p.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await p.waitForFunction(() => document.querySelector('.letter-cut p')?.textContent.includes('已停止'))
    await generate.click()
    await over()
    assert.match(await generate.textContent(), /下载/)
    const preview = p.locator('.letter-perf video')
    await preview.waitFor()
    await p.waitForFunction(() => document.querySelector('.letter-perf video')?.readyState >= 2)
    assert.equal(await preview.evaluate((v) => v.duration), 14)
    const got = p.waitForEvent('download')
    await generate.click()
    await checkFile(await got, width < height)
    assert.equal(await p.evaluate(() => window.generated.size), 1)
    await p.locator('.letter-gate button[aria-pressed=false]').click()
    await loaded.waitFor()
    assert.equal(await p.evaluate(() => window.generated.size), 0)
    await generate.click()
    await p.locator('.letter-cut progress').waitFor()
    await p.keyboard.press('Escape')
    await p.waitForFunction(() => document.activeElement.matches('.mail-altitude .mail-cinema'))
    await p.keyboard.press('Escape')
    await field.waitFor()
    assert.equal(await field.inputValue(), letter)
    assert.equal(await p.evaluate(() => window.generated.size), 0)
    assert.equal(
      await p.evaluate(
        (text) => JSON.stringify([location.href, localStorage, sessionStorage, history.state]).includes(text),
        letter,
      ),
      false,
    )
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
