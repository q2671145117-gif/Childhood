// node tests/atmosphere.mjs [--screenshots]. Synthetic silent clip and demonstration prints only.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const file = execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', [
  '-v',
  'error',
  '-f',
  'lavfi',
  '-i',
  'gradients=s=480x270:c0=0x619498:c1=0xffb291:c2=0xffeb99:n=3:speed=0.07:duration=3',
  '-threads',
  '1',
  '-c:v',
  'libvpx',
  '-pix_fmt',
  'yuv420p',
  '-deadline',
  'realtime',
  '-f',
  'webm',
  '-',
]).toString('base64')
const server = await createServer({
  mode: 'test',
  cacheDir: 'node_modules/.vite-atmosphere',
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
let browser
try {
  await server.listen()
  const url = server.resolvedUrls.local[0]
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const mobile = width === 390
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: mobile ? 'reduce' : 'no-preference',
    })
    page.setDefaultTimeout(9000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (r) => (r.request().url().startsWith(url) ? r.continue() : r.abort()))
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'connection', {
        value: { downlink: 10, rtt: 50, effectiveType: '4g', saveData: false },
      }),
    )
    let sampleReads = 0
    page.on('request', (req) => {
      if (req.url().includes('/films/paper-plane.')) sampleReads++
    })
    await page.goto(url + '#/')
    await page.locator('.hero[data-phase=ready]').waitFor()
    const plane = page.getByRole('button', { name: '播放纸飞机短片' })
    if (mobile) {
      await plane.waitFor()
      assert.equal(sampleReads, 0)
      // Simulate a browser requiring another gesture after a cold network read.
      await page.evaluate(() => {
        const video = document.querySelector('.film-light video')
        video.play = () => {
          delete video.play
          return Promise.reject(new DOMException('needs a tap', 'NotAllowedError'))
        }
      })
      await plane.click()
      await page.waitForFunction(() => document.querySelector('.film-light video')?.hasAttribute('src'))
      await plane.waitFor()
      await plane.click()
    }
    await page.waitForFunction(
      () => document.querySelector('.hero .film-light[data-plane][data-playing] video')?.currentTime > 0.1,
    )
    if (process.argv.includes('--screenshots')) {
      await page.waitForTimeout(2800)
      await page.screenshot({ path: '/tmp/exhibit-' + width + '-plane.jpg', quality: 87 })
    }
    await page.locator('.film-key').click()
    await plane.waitFor()
    assert.equal(sampleReads, 1)
    await page.evaluate(async (file) => {
      const { localFilmDB, filmChanged } = await import('/src/film.ts')
      const db = await localFilmDB()
      const video = new Blob([Uint8Array.from(atob(file), (c) => c.charCodeAt(0))], { type: 'video/webm' })
      await db.put(
        'live',
        { file: video, name: crypto.randomUUID() + '.webm', mode: 'all', intensity: 74 },
        'film',
      )
      db.close()
      filmChanged()
    }, file)
    const playing = async () =>
      page.waitForFunction(() => {
        const v = document.querySelector('.film-light[data-playing] video')
        return v && !v.paused && v.muted && v.loop && v.currentTime > 0
      })
    const snap = async (title) => {
      if (!process.argv.includes('--screenshots')) return
      await page.waitForTimeout(1700)
      await page.screenshot({ path: '/tmp/exhibit-' + width + '-' + title + '.jpg', quality: 85 })
    }
    const button = page.locator('.film-key')
    await page.locator('.hero .film-light:not([data-plane])').waitFor()
    await button.waitFor()
    // A new publication does not override the reader's explicit stop.
    assert.equal(await page.locator('.film-light video').getAttribute('src'), null)
    await button.click()
    await playing()
    await snap('cover')
    await page.locator('.film-return').click()
    await page.locator('.frame-info').waitFor()
    assert.equal(await page.locator('.film-light video').evaluate((v) => v.paused), true)
    await button.click()
    await playing()
    await page.locator('[aria-label="下一张封面"]').click()
    await page.locator('.frame-info').waitFor()
    await page.evaluate(() => {
      window.originalVideo = document.querySelector('.film-light video')
    })
    const go = async (path) =>
      page.evaluate((path) => {
        location.hash = '#/' + path
      }, path)
    const room = mobile ? 'kids' : 'teacher'
    await go(room + '/passage')
    const card = page.locator('main .passage-print[aria-current]')
    await card.waitFor()
    await playing()
    assert.equal(await page.locator('.film-light video').evaluate((v) => v === window.originalVideo), true)
    await snap('passage')
    const number = page.locator('main .frame-steps input')
    assert.equal(await number.inputValue(), '1')
    const center = await card.boundingBox()
    const x = center.x + center.width / 2,
      y = center.y + center.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - (mobile ? 0 : 280), y - (mobile ? 130 : 0), { steps: 6 })
    await page.mouse.up()
    assert.equal(await number.inputValue(), '2')
    if (!mobile) {
      await page.waitForTimeout(240)
      if (process.argv.includes('--screenshots'))
        await page.screenshot({ path: '/tmp/passage-in-progress.jpg' })
    }
    await page.keyboard.press('ArrowRight')
    await page.waitForFunction(() => document.querySelector('.frame-steps input').value === '3')
    const title = await card.getAttribute('aria-label')
    await page.waitForTimeout(1120)
    await card.click({ force: true })
    await page.locator('dialog[open]').waitFor()
    await page.waitForFunction(() => document.querySelector('.film-light video').paused)
    await page.keyboard.press('Escape')
    await page.locator('dialog[open]').waitFor({ state: 'detached' })
    await playing()
    assert.equal(title, await card.getAttribute('aria-label'))
    await page.locator('main .scene-links a').first().click()
    await page.locator(mobile ? '.fair-sky .film-light' : '.hall-far .film-light').waitFor()
    await playing()
    assert.equal(await number.inputValue(), '3')
    await snap('other')
    if (!mobile) {
      await button.click()
      await page.getByRole('button', { name: '熄灯' }).click()
      await page.waitForFunction(() => {
        const film = document.querySelector('.dimmed .film-light:not([data-playing])')
        return film && getComputedStyle(film).opacity === '0' && film.querySelector('video').paused
      })
      await page.getByRole('button', { name: '开灯' }).click()
      await button.click()
      await playing()
    }
    await page.locator('main .scene-links a[href$=passage]').click()
    await card.waitFor()
    assert.equal(title, await card.getAttribute('aria-label'))
    await page.locator('main .passage-play').click()
    await page.waitForFunction(() => document.querySelector('.frame-steps input').value === '4')
    await page.locator('main .passage-play').click()
    for (const [w, h] of [
      [320, 690],
      [430, 900],
      [668, 375],
      [768, 1024],
      [851, 614],
      [1024, 740],
      [1250, 800],
    ]) {
      await page.setViewportSize({ width: w, height: h })
      await page.waitForTimeout(100)
      const issue = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            '.gallery-head h1,.scene-links a,.gallery-lamp,.passage-play,.toggle,.film-key,.frame-steps button',
          ),
        ]
          .filter((el) => {
            const r = el.getBoundingClientRect()
            return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 2)
          })
          .map((el) => el.outerHTML.slice(0, 105)),
      )
      assert.deepEqual(issue, [], room + ' ' + w + ' ' + JSON.stringify(issue))
    }
    for (const [route, host] of [
      ['dates', '.observatory-sky'],
      ['dates/year', '.annual'],
      ['kids/wall', '.wall'],
      ['growth', 'main'],
      ['future', '.evening'],
    ]) {
      await go(route)
      await page.locator(host + '>.film-light').waitFor()
      await playing()
    }
    await page.evaluate(async () => (await import('/src/film.ts')).resetLocalFilm())
    await button.waitFor({ state: 'detached' })
    assert.equal(await page.locator('.film-light').count(), 0)
    assert.deepEqual(errors, [])
    await page.close()
    console.log(
      width,
      'muted playback, cover, passage, gallery restore, autoplay, breakpoints and withdrawal passed',
    )
  }
} finally {
  await browser?.close()
  await server.close()
}
