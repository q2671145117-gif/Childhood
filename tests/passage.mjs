// Real touch sequences, including cancellation and rapid input during a glide.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const cacheDir = mkdtempSync(join(tmpdir(), 'childhood-passage-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  configLoader: 'native',
  logLevel: 'error',
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false, fs: { allow: [process.cwd(), cacheDir] } },
})

async function check(page, room, phone) {
  const root = app.resolvedUrls.local[0]
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    if (route.request().url().startsWith(root)) return route.continue()
    errors.push('External request')
    return route.abort()
  })
  await page.goto(root + '#/' + room + '/passage')
  const current = page.locator('.passage-print[aria-current]')
  const stage = page.locator('.passage-stage')
  const range = page.locator('.frame-steps input')
  const viewer = page.locator('dialog[open]')
  await current.waitFor()
  await page.evaluate(() => document.fonts.ready)
  const expect = async (n) => {
    await page.waitForFunction((n) => Number(document.querySelector('.frame-steps input').value) === n, n)
    assert.equal(await page.evaluate(() => history.state?.position ?? 0), n - 1)
    assert.equal(await viewer.count(), 0)
  }
  const center = () =>
    stage.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]
    })
  await expect(1)
  const count = Number(await range.getAttribute('max'))
  if (phone) {
    const cdp = await page.context().newCDPSession(page)
    let [x, y] = await center()
    const touch = (type, ...points) =>
      cdp.send('Input.dispatchTouchEvent', {
        type: 'touch' + type,
        touchPoints: points.map(([dx, dy], i) => ({ id: i + 1, x: x + dx, y: y + dy })),
      })
    const swipe = async (...moves) => {
      await touch('Start', [0, 0])
      for (const point of moves) await touch('Move', point)
      await touch('End')
    }
    await swipe([11, 0])
    await expect(1)
    await touch('Start', [0, 0])
    await touch('Move', [-83, 0])
    await page.waitForFunction(() => {
      const frame = document.querySelector('.passage-print[aria-current]')
      const gap = Math.abs(frame.offsetTop - frame.closest('.passage-stage').clientHeight / 2)
      return matchMedia('(prefers-reduced-motion: reduce)').matches ? gap < 1 : gap > 20
    })
    await touch('Cancel')
    await expect(1)
    await page.locator('.passage-play').tap()
    await swipe([-48, 0])
    await swipe([-48, 0])
    await expect(3)
    assert.equal(await page.locator('.passage-play').innerText(), '自动穿行')
    // The longer second leg must not change the axis chosen on the first.
    await swipe([-48, 0], [-60, 144])
    await expect(4)
    await swipe([0, 48], [-145, 70])
    await expect(3)
    await swipe([85, 85])
    await expect(3)
    await touch('Start', [0, 0])
    await touch('Move', [-112, 0])
    await touch('Cancel')
    await expect(3)
    await swipe([0, -104])
    await expect(4)
    await swipe([108, 0])
    await expect(3)
    if (room === 'teacher') {
      // A second finger interrupts the preview. Browser zoom and pan still work.
      await touch('Start', [0, 0])
      await touch('Move', [30, 0])
      await touch('Start', [30, 0], [-30, 0])
      for (let i = 40; i <= 100; i += 10) await touch('Move', [i, 0], [-i, 0])
      await touch('End')
      await page.waitForFunction(() => visualViewport.scale > 1.05)
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('.passage-stage')).touchAction === 'auto',
      )
      const left = await page.evaluate(() => visualViewport.offsetLeft)
      await swipe([-60, 0], [-95, 0])
      await page.waitForFunction((left) => visualViewport.offsetLeft > left + 5, left)
      await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
      await page.waitForFunction(
        () => getComputedStyle(document.querySelector('.passage-stage')).touchAction === 'pinch-zoom',
      )
      await expect(3)
    } else {
      await page.locator('.gallery-author select').selectOption({ index: 1 })
      await expect(1)
      const filtered = Number(await range.getAttribute('max'))
      assert(filtered > 1 && filtered < count)
      await swipe([90, 0])
      await expect(filtered)
      await swipe([-90, 0])
      await expect(1)
    }
    await page.setViewportSize({ width: 844, height: 390 })
    await page.locator('.passage-stage[data-axis=x]').waitFor()
    ;[x, y] = await center()
    const before = Number(await range.inputValue())
    await swipe([-125, 0])
    await expect(before + 1)
    await swipe([0, 57])
    await expect(before)
    await page.locator('.frame-steps button:last-child').tap()
    await expect(before + 1)
    await page.locator('.frame-steps button:first-child').tap()
    await expect(before)
    if (room === 'kids') {
      // At an 18px minimum the play control used to intercept the next arrow.
      await page.setViewportSize({ width: 320, height: 568 })
      await page.locator('.passage-stage[data-axis=y]').waitFor()
      await page.locator('.frame-steps button:last-child').tap()
      await expect(before + 1)
      await page.locator('.passage-play').tap()
      assert.equal(await page.locator('.passage-play').innerText(), '停在这里')
      await page.locator('.passage-play').tap()
      await page.locator('.frame-steps button:first-child').tap()
      await expect(before)
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await page.locator('.passage-stage[data-axis=y]').waitFor()
  } else {
    const [x, y] = await center()
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 280, y + 12, { steps: 6 })
    await page.mouse.up()
    await expect(2)
    await page.keyboard.press('ArrowRight')
    await expect(3)
    await page.mouse.move(x, y)
    await page.mouse.wheel(0, -100)
    await expect(2)
    await range.press('End')
    await expect(count)
    await range.press('Home')
    await expect(1)
  }
  const title = (await current.getAttribute('aria-label')).replace('查看原幅 ', '')
  if (phone) await current.tap()
  else await current.press('Enter')
  await viewer.waitFor()
  assert.equal(await viewer.locator('.pv-heading strong').textContent(), title)
  const span = await viewer.locator('.pv-heading span').textContent()
  assert.deepEqual(span.split('/').map(Number), [
    Number(await range.inputValue()),
    Number(await range.getAttribute('max')),
  ])
  await viewer.locator('.pv-star').click()
  await viewer.locator('.pv-star[aria-pressed=true]').waitFor()
  await page.keyboard.press('Escape')
  await viewer.waitFor({ state: 'detached' })
  assert.equal(await current.getAttribute('aria-label'), '查看原幅 ' + title)
  assert.deepEqual(errors, [])
}

let browser
try {
  await app.listen()
  for (const [room, phone] of [
    ['teacher', true],
    ['kids', true],
    ['teacher', false],
  ]) {
    browser = await chromium.launch({
      executablePath:
        process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
      args: room === 'kids' ? ['--blink-settings=minimumFontSize=18'] : [],
    })
    const page = await browser.newPage({
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: phone,
      hasTouch: phone,
      locale: 'zh-CN',
      reducedMotion: room === 'kids' ? 'reduce' : 'no-preference',
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(12000)
    await check(page, room, phone)
    await browser.close()
    console.log(room, 'passage', phone ? 'touch' : 'desktop', 'passed')
  }
} finally {
  await browser?.close()
  await app.close()
  rmSync(cacheDir, { recursive: true, force: true })
}
