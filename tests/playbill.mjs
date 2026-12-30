// Standalone, public-only, no photos fetched while browsing a programme.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const cacheDir = await mkdtemp(join(tmpdir(), 'playbill-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
async function check(browser, width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: width < 800 && engine !== 'firefox',
    hasTouch: width < 800,

    reducedMotion: width === 390 ? 'reduce' : 'no-preference',
    serviceWorkers: 'block',
  })
  const root = app.resolvedUrls.local[0]
  const l = (s) => page.locator(s)
  const errors = [],
    images = []
  page.setDefaultTimeout(13000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (!url.startsWith(root)) {
      errors.push('remote request')
      return route.abort()
    }
    if (url.includes('/photos/')) images.push(url)
    return route.continue()
  })
  const click = (locator) => (width === 390 ? locator.tap() : locator.click())
  const button = (name) => page.getByRole('button', { name, exact: true })
  const names = () =>
    page.evaluate(async () => {
      // Only a window of the mounts is present on a phone.
      const { tray } = await import('/src/selection.ts')
      const { seed } = await import('/src/seed.ts')
      return tray.read().map((id) => {
        const { category, date } = seed.find((p) => p.id === id)
        return { id, category, date }
      })
    })
  const fit = async (w, h) => {
    await page.setViewportSize({ width: w, height: h })
    await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))))
    const problems = await page.evaluate(() => {
      const issue = []
      const screen = document.querySelector('.bill')
      const box = screen.getBoundingClientRect()
      if (box.x < -1 || box.y < 0 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1)
        issue.push('outside')
      const bounds = (s) => screen.querySelector(s).getBoundingClientRect()
      if (bounds('.bill-poster').bottom > bounds('.bill-actions').top + 0.5) issue.push('overlap')
      if (bounds('.bill-meta').bottom > bounds('.bill-poster').top + 0.5) issue.push('heading')
      const title = document.createRange()
      title.selectNodeContents(screen.querySelector('h2'))
      const text = title.getBoundingClientRect()
      if (text.left < bounds('.bill-prev').right - 2 || text.right > bounds('.bill-next').left + 2)
        issue.push('title')
      for (const el of screen.querySelectorAll('button,a')) {
        const b = el.getBoundingClientRect()
        if (!el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)))
          issue.push(el.className || 'hit target')
        if (b.left < box.left || b.right > box.right || b.width < 31 || b.height < 31) issue.push('size')
        if (el.scrollHeight > el.clientHeight + 1) issue.push('wrap')
      }
      return issue
    })
    assert.deepEqual(problems, [], String([engine, w, h, problems]))
  }
  try {
    await page.goto(root + '#/screening')
    await l('.bill[data-theme=days]').waitFor()
    await click(button('下一场'))
    await l('.bill[data-theme=pair]').waitFor()
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(
        document
          .querySelector('.bill')
          .getAnimations({ subtree: true })
          .filter((a) => a.effect.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => {})),
      )
    })
    if (width === 390) {
      assert.equal(
        await l('.bill').evaluate((el) =>
          el.getAnimations({ subtree: true }).some((a) => a.playState === 'running'),
        ),
        false,
      )
    } else {
      assert(
        await l('.bill-sail')
          .first()
          .evaluate((el) => el.getAnimations().some((a) => a.playState === 'running')),
      )
    }
    for (const [w, h] of width === 390
      ? [
          [320, 568],
          [375, 667],
          [568, 320],
          [844, 390],
          [390, 844],
        ]
      : [
          [320, 320],
          [360, 390],
          [400, 375],
          [460, 450],
          [500, 360],
          [536, 380],
          [667, 375],
          [740, 660],
          [900, 700],
          [768, 1024],
          [1440, 900],
        ])
      await fit(w, h)
    const paper = await l('.bill').boundingBox()
    await page.mouse.move(paper.x + paper.width * 0.76, paper.y + paper.height * 0.82)
    await page.mouse.down()
    await page.mouse.move(paper.x + paper.width * 0.24, paper.y + paper.height * 0.84, { steps: 6 })
    await page.mouse.up()
    await l('.bill[data-theme=kids]').waitFor()
    await page.keyboard.press('ArrowLeft')
    await l('.bill[data-theme=pair]').waitFor()
    assert.equal(images.length, 0)
    await click(button('一键放映'))
    await l('.screen-print[aria-busy=false]').waitFor()
    assert.equal(await l('.screening').getAttribute('data-playing'), 'true')
    assert.equal(await l('.lamp-switch').evaluate((el) => el === document.activeElement), true)
    const first = await names()
    assert.equal(first.length, 8)
    for (let i = 0; i < first.length; i += 2) {
      assert.equal(first[i].date, first[i + 1].date)
      assert.equal(first[i].category, 'teacher')
      assert.equal(first[i + 1].category, 'kids')
    }
    await click(button('换场'))
    await l('.bill[data-theme=pair]').waitFor()
    assert.equal(await l('.bill-project').evaluate((el) => el === document.activeElement), true)
    assert.equal(await l('.projection-link').count(), 0)
    await click(button('上一场'))
    await click(button('一键放映'))
    await l('.screen-print[aria-busy=false]').waitFor()
    assert.notDeepEqual(await names(), first)
    await click(button('整理'))
    await click(button('移出'))
    await click(button('完成'))
    assert.equal(await l('.bill-back').count(), 0)
    assert.equal((await names()).length, 7)
    await page.reload()
    await l('.bill').waitFor()
    await click(l('.bill a'))
    await l('.contact-line').first().waitFor()
    assert.equal(await l('.projection-link').count(), 0)
    assert.deepEqual(errors, [])
    console.log(engine, width, 'projection, fit, consent, change and manual picks passed')
  } finally {
    await page.close()
  }
}
let browser
try {
  await app.listen()
  browser = await { chromium, firefox, webkit }[engine].launch(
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
  for (const [w, h] of [
    [390, 844],
    [1440, 900],
  ])
    await check(browser, w, h)
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
