// Browser-only rehearsal, using bundled and generated footage. No project
// credentials, private images, remote requests or writes to an exhibition.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.FILM_BROWSER || 'chromium'
const directory = mkdtempSync(join(tmpdir(), 'film-monitor-'))
const site = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'error',
  cacheDir: join(directory, 'cache'),
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
const landscape = resolve('public/films/paper-plane.mp4')
const portrait = join(directory, 'portrait.mp4')
const closeTo = (observed, expected, dx = 0.01) =>
  assert.ok(Math.abs(observed - expected) < dx, observed + ' expected ' + expected)

async function check(browser, w, h, motion) {
  const phone = w < 900
  const demo = phone ? portrait : landscape
  const page = await browser.newPage({
    viewport: { width: w, height: h },
    locale: 'zh-CN',
    reducedMotion: motion ? 'no-preference' : 'reduce',
    hasTouch: phone,
    isMobile: phone && engine !== 'firefox',
  })
  page.setDefaultTimeout(14000)
  const root = site.resolvedUrls.local[0]
  const faults = []
  page.on('pageerror', (e) => faults.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith(root) && !/^(blob|data):/.test(r.url())) faults.push(r.resourceType())
  })
  const b = (name) => page.getByRole('button', { name, exact: true })
  const editor = page.locator('.film-studio')
  const video = editor.locator('video')
  const mode = (i) => editor.locator('.film-views button').nth(i)
  const enlarge = b('放大预览')
  const shrink = b('返回编辑')
  const play = editor.locator('.film-transport')
  const track = editor.getByRole('slider', { name: '预览位置' })
  const image = editor.locator('.film-reflection')
  const metadata = () => video.evaluate((p) => [p.currentSrc, p.currentTime, p.paused])
  const frames = async (twin = true) => {
    const sizes = await editor.evaluate((el) => {
      const box = el.querySelector('.film-frame').getBoundingClientRect()
      for (const action of el.querySelectorAll('.film-views button')) {
        const r = action.getBoundingClientRect()
        if (
          r.x < 0 ||
          r.right > innerWidth ||
          r.top < -1 ||
          r.bottom > innerHeight ||
          !action.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        )
          throw Error('inaccessible ' + action.textContent)
      }
      return [...el.querySelectorAll('.film-window')].map((surface) => {
        const rect = surface.getBoundingClientRect()
        if (
          rect.left < box.x - 1 ||
          rect.right > box.right + 1 ||
          rect.top < box.top - 1 ||
          rect.bottom > box.bottom + 1
        )
          throw Error('cropped gate ' + JSON.stringify(rect))
        return {
          ratio: rect.width / rect.height,
          width: rect.width,
          height: rect.height,
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
        }
      })
    })
    if (twin) {
      assert.equal(sizes.length, 2)
      const [desk, cell] = sizes
      closeTo(desk.ratio, 16 / 9, 0.02)
      closeTo(cell.ratio, 9 / 16, 0.02)
      assert(desk.right < cell.left || desk.bottom < cell.top)
    }
    return sizes
  }
  // The two views must depict the same moment, including the first frame
  // after a paused seek. Compare a small grid on synthetic data only.
  const sameImage = async () => {
    await page.waitForFunction(
      () => {
        const v = document.querySelector('.film-monitor video'),
          mirror = document.querySelector('.film-reflection')
        if (!mirror || mirror.width < 10 || !v || v.seeking || v.readyState < 2 || !v.paused) return false
        const grid = document.createElement('canvas')
        grid.width = 40
        grid.height = 20
        const ctx = grid.getContext('2d')
        const sample = (source) => {
          ctx.clearRect(0, 0, 40, 20)
          ctx.drawImage(source, 0, 0, 40, 20)
          return ctx.getImageData(0, 0, 40, 20).data
        }
        // Downsample along the same two steps. Direct 1280→40 and
        // 1280→640→40 use different browser filtering kernels.
        const reference = document.createElement('canvas')
        reference.width = mirror.width
        reference.height = mirror.height
        reference.getContext('2d').drawImage(v, 0, 0, reference.width, reference.height)
        const a = sample(reference),
          b = sample(mirror)
        const changed = a.reduce((n, c, i) => n + Math.abs(c - b[i]), 0) / a.length
        return b[3] === 255 && changed < 0.5
      },
      null,
      { timeout: 3500 },
    )
  }
  const stable = async () =>
    editor.locator('.film-monitor').evaluate((el) =>
      Promise.allSettled(
        el
          .getAnimations({ subtree: true })
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished),
      ),
    )
  try {
    await page.goto(root + '#/admin')
    await b('背景视频').click()
    await b('选择背景视频').waitFor()
    await editor.locator('input[type=file]').setInputFiles(demo)
    await editor.locator('video').evaluate((el) => el.pause())
    await editor.locator('.film-size:enabled').waitFor()
    await track.fill('1.1')
    await b('双屏').click()
    await stable()
    await sameImage()
    const saved = await metadata()
    assert(saved[2])
    await editor
      .locator(phone ? '.film-window[data-winding="vertical"]' : '.film-pocket[data-winding="horizontal"]')
      .waitFor()
    assert.equal(await editor.locator('.mast').count(), 2)
    const small = await frames()
    await enlarge.click()
    await shrink.waitFor()
    await stable()
    const large = await frames()
    assert(large[1].width > small[1].width)
    assert.deepEqual(await metadata(), saved)
    assert.equal(await editor.locator('video').count(), 1)
    assert.equal(await editor.locator('footer').isVisible(), false)
    await track.fill('2.7')
    await sameImage()
    await play.click()
    await page.waitForFunction(() => document.querySelector('dialog video').currentTime > 2.85)
    await play.click()
    await sameImage()
    // Entering, turning and leaving must not seek or recreate the video.
    const paused = await metadata()
    await page.setViewportSize({ width: h, height: w })
    await stable()
    await frames()
    await mode(2).click()
    await stable()
    closeTo((await frames(false))[0].ratio, 9 / 16)
    assert.equal(await image.count(), 0)
    await mode(1).click()
    await stable()
    closeTo((await frames(false))[0].ratio, 16 / 9)
    assert.deepEqual(await metadata(), paused)
    await page.setViewportSize({ width: w, height: h })
    await b('双屏').click()
    await page.goBack()
    await enlarge.waitFor()
    await page.goForward()
    await shrink.waitFor()
    await page.keyboard.press('Escape')
    await enlarge.waitFor()
    assert.equal(await editor.isVisible(), true)
    assert.deepEqual(await metadata(), paused)
    const testScene = editor.getByLabel('试放场景')
    const position = () => editor.locator('.film-modes [aria-pressed="true"]').textContent()
    assert.equal(await testScene.count(), 0)
    await b('展厅').click()
    assert.equal(await editor.locator('.mast').count(), 0)
    assert.equal(await testScene.inputValue(), 'line')
    const density = () => video.evaluate((el) => +getComputedStyle(el).opacity)
    await stable()
    const sky = await density()
    closeTo(sky, 0.28)
    assert.equal(await editor.locator('.film-panorama').count(), 2)
    await sameImage()
    await testScene.selectOption('wall')
    await stable()
    closeTo(await density(), sky * 0.55)
    assert.equal(await editor.locator('.film-hanging i').count(), 16)
    assert.equal(await position(), '展厅')
    await b('首页与展厅').click()
    for (const target of ['cover', 'wall', 'line']) {
      await testScene.selectOption(target)
      await stable()
      await sameImage()
      assert.equal(await editor.locator('.mast').count(), target === 'cover' ? 2 : 0)
      assert.equal(await position(), '首页与展厅')
      assert.deepEqual(await metadata(), paused)
      assert.equal(await video.count(), 1)
    }
    await mode(0).click()
    assert.equal(await testScene.count(), 0)
    assert.equal(await editor.locator('.film-panorama').count(), 0)
    await b('双屏').click()
    await sameImage()
    assert.equal(await testScene.inputValue(), 'line')
    if (!motion) await b('首页').click()
    await sameImage()
    if (motion) {
      await b('本机剪辑').click()
      const start = editor.getByLabel('开始秒数')
      await start.fill('0.6')
      await start.press('Enter')
      await track.fill('1.9')
      await enlarge.click()
      await shrink.waitFor()
      await stable()
      await frames()
      await track.fill('2.3')
      await sameImage()
      await testScene.selectOption('wall')
      await sameImage()
      await shrink.click()
      await enlarge.waitFor()
      closeTo(+(await start.inputValue()), 0.6)
      closeTo((await metadata())[1], 2.3, 0.1)
      await page.keyboard.press('Escape')
      await b('本机剪辑').waitFor()
      assert.equal(await position(), '首页与展厅')
      await b('首页').click()
    }
    // A refused surface must leave a usable, single-screen player.
    await mode(1).click()
    await page.evaluate(() => {
      const proto = HTMLCanvasElement.prototype
      const native = proto.getContext
      proto.getContext = function (...args) {
        if (this.matches('.film-reflection')) {
          proto.getContext = native
          return null
        }
        return native.apply(this, args)
      }
    })
    await b('双屏').click()
    await editor.getByText('双屏暂不可用，已切换到手机预览。').waitFor()
    await mode(1).click()
    await b('双屏').click()
    await sameImage()
    await image.evaluate((el) => el.dispatchEvent(new Event('contextlost')))
    await editor.getByText('双屏暂不可用，已切换到手机预览。').waitFor()
    assert.equal(await video.count(), 1)
    assert.deepEqual(faults, [])
    console.log(engine, w, h, '双屏同步、放大、旋转、进退、恢复通过')
  } finally {
    await page.close()
  }
}

let browser
try {
  execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
    '-loglevel',
    'error',
    '-i',
    landscape,
    '-vf',
    'transpose=clock,scale=360:640',
    '-threads',
    '2',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-an',
    portrait,
  ])
  await site.listen()
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  for (const [w, h, animated] of [
    [1440, 900, true],
    [390, 844, true],
    [320, 568, false],
    [568, 320, false],
  ])
    await check(browser, w, h, animated)
} finally {
  await browser?.close()
  await site.close()
  rmSync(directory, { recursive: true, force: true })
}
