// node tests/train.mjs — only packaged demo images, in isolated browser contexts.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const day = (n) => new Date(Date.UTC(2022, 0, 1 + n)).toISOString().slice(0, 10)
// The chosen cover is in the middle of each day. Distinct URLs let a drag
// reveal any requests for the dates between departure and arrival.
const fixture = `
const dateAt = ${day}
const count = Number(new URLSearchParams(location.search).get('days'))
const originals = seed.slice()
seed.length = 0
for(let i=0;i<count;i++){
  for (let k=0;k<3;k++){
    const p=originals[(i+k)%originals.length]
    const id=i+'-'+k
    seed.push({...p, id, title:'样片 '+id, child:'', caption:'', date:dateAt(i),
      src:p.src+'?print='+id, thumb:p.thumb+'?proof='+id,
      album:{coverId:i+'-1'}, published:true})
  }
}
defaults.covers=seed.slice(0,5).map(p=>p.id)
`
const cacheDir = await mkdtemp(join(tmpdir(), 'train-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
  plugins: [
    {
      name: 'test-train-stops',
      enforce: 'pre',
      transform(source, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return source + '\n' + fixture
      },
    },
  ],
})

async function run(browser, width, height, reducedMotion, days) {
  const mobile = width < 900
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion,
  })
  const base = app.resolvedUrls.local[0]
  const errors = [],
    prints = []
  const touch = mobile && (await page.context().newCDPSession(page))
  const clock = !mobile && reducedMotion === 'reduce'
  if (clock) await page.clock.install()
  page.setDefaultTimeout(10000)
  page.on('pageerror', (err) => errors.push(err.message))
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (!url.startsWith(base)) {
      errors.push('Unexpected remote request')
      return route.abort()
    }
    if (url.includes('/photos/')) prints.push(new URL(url).search)
    return route.continue()
  })
  const get = (selector) => page.locator(selector)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const ticket = get('.train-ticket')
  const slider = get('.train-route input')
  const list = get('.train-jump select')
  const shown = get('.train-print[data-flight="shown"]')
  const at = async (i) => {
    await get(
      '.train-stack[aria-busy="false"] [data-flight="shown"] img[data-print-source="' + i + '-1"]',
    ).waitFor()
    assert.equal(await ticket.getAttribute('href'), '#/dates/' + day(i))
    assert.equal(await page.evaluate(() => history.state.diaryDay), day(i))
    assert.equal(await shown.count(), 1)
    assert(await shown.locator('img').evaluate((img) => img.naturalWidth > 0))
  }
  async function drag(target, start, end, hold) {
    const r = await target.boundingBox()
    const point = (t) => ({ x: r.x + r.width * (start + (end - start) * t), y: r.y + r.height * 0.45 })
    const send = (type, points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points })
    if (touch) await send('touchStart', [point(0)])
    else {
      await page.mouse.move(point(0).x, point(0).y)
      await page.mouse.down()
    }
    for (let step = 1; step <= 8; step++) {
      const { x, y } = point(step / 8)
      if (touch) await send('touchMove', [{ x, y }])
      else await page.mouse.move(x, y)
    }
    if (hold) await hold()
    if (touch) await send('touchEnd', [])
    else await page.mouse.up()
  }
  const trip = async () => {
    assert.equal(await list.locator('option').count(), 1)
    assert.deepEqual(prints, ['?print=0-1'])
    if (height > 500) {
      assert.equal(await slider.getAttribute('max'), String(days - 1))
      const track = await slider.boundingBox()
      let stop
      await drag(slider, 0.08, 0.72, async () => {
        await get('.train-engine output').waitFor()
        stop = Number(await slider.inputValue())
        assert(stop > 0 && stop < days - 1)
        assert.equal(await slider.getAttribute('aria-valuetext'), day(stop))
        assert.equal(await ticket.getAttribute('href'), '#/dates/' + day(0))
        assert.deepEqual(prints, ['?print=0-1'])
      })
      await at(stop)
      assert.deepEqual(prints, ['?print=0-1', '?print=' + stop + '-1'])
      // Changing the number of digits in the counter must not shrink
      // the control under the pointer or move the release to another day.
      assert(Math.abs((await slider.boundingBox()).width - track.width) < 1)
      await drag(slider, 0.72, -0.03, async () => {
        const note = get('.train-engine output')
        await note.waitFor()
        const box = await note.boundingBox()
        assert(box.x >= 0 && box.x + box.width <= width)
        assert.equal(await slider.inputValue(), '0')
        assert.equal(prints.length, 2)
      })
      await at(0)
      await get('.train-engine output').waitFor({ state: 'detached' })
      await slider.press('End')
      await at(days - 1)
      await slider.press('ArrowLeft')
      await at(days - 2)
    }
    await list.focus()
    await list
      .locator('option')
      .nth(days - 1)
      .waitFor({ state: 'attached' })
    assert.equal(await list.locator('option').count(), days)
    await list.selectOption(day(3))
    await at(3)
    // Reverse immediately, while the previous print may still be leaving.
    await button('上一站').click()
    await at(2)
    await button('下一站').click()
    await at(3)
    await drag(get('.train-window'), 0.8, 0.23)
    await at(4)
    assert.equal(await get('dialog.pv').count(), 0)
    await ticket.press('Home')
    await at(0)
    await ticket.press('ArrowLeft')
    await at(days - 1)
    await ticket.press('ArrowRight')
    await at(0)
    if (clock) {
      await get('main').focus()
      await page.keyboard.press('Space')
      await get('.train[data-running]').waitFor()
      const hidden = async (value) => {
        await page.evaluate((hide) => {
          if (hide) Object.defineProperty(document, 'hidden', { value: true, configurable: true })
          else delete document.hidden
          document.dispatchEvent(new Event('visibilitychange'))
        }, value)
        await get('.train[data-rest]').waitFor({ state: value ? 'visible' : 'detached' })
      }
      const before = prints.length
      await hidden(true)
      await page.clock.fastForward(60000)
      await at(0)
      assert.equal(prints.length, before)
      await hidden(false)
      await page.clock.fastForward(15000)
      await at(1)
      await page.keyboard.press('Escape')
      await get('.train:not([data-running])').waitFor()
    }
    if (width === 390 && reducedMotion === 'reduce') {
      const held = Promise.withResolvers()
      const nextStop = (url) => url.search === '?print=1-1'
      await page.route(nextStop, async (route) => {
        await held.promise
        await route.continue().catch(() => {})
      })
      try {
        await button('下一站').click()
        await get('.train-stack[aria-busy=true]').waitFor()
        await shown.tap()
        await get('dialog.pv[open]').waitFor()
      } finally {
        held.resolve()
        await page.unroute(nextStop)
      }
      await get('.train-stack[aria-busy=false]').waitFor({ state: 'attached' })
      await page.goBack()
      await get('dialog.pv').waitFor({ state: 'detached' })
      await at(0)
      await button('发车').click()
      await get('.toggle').click()
      await get('.train[data-running][data-rest]').waitFor()
      await page.keyboard.press('Escape')
      await get('.train[data-running]:not([data-rest])').waitFor()
      await button('停车').click()
    }
    await list.selectOption(day(4))
    await at(4)
  }
  const fits = async (w = width, h = height) => {
    assert.deepEqual(
      await page.evaluate(() => [
        document.documentElement.scrollWidth,
        document.documentElement.scrollHeight,
        scrollX,
        scrollY,
      ]),
      [w, h, 0, 0],
    )
  }
  async function rotate(w, h) {
    await page.setViewportSize({ width: w, height: h })
    await page.waitForFunction(([x, y]) => innerWidth === x && innerHeight === y, [w, h])
    await fits(w, h)
  }
  const fog = async () => {
    await button('看窗外').click()
    await get('.train[data-bare] .train-stack[inert]').waitFor({ state: 'attached' })
    const glass = get('.train-breath canvas')
    if (days === 1) {
      // A memory-limited browser can reject just this drawing surface.
      // The train and its current ticket must survive both failure paths.
      const recover = async () => {
        const retry = button('暂时画不了，再试一次')
        await retry.waitFor()
        await get('.train-fog-key:focus').waitFor()
        assert.equal(await glass.count(), 0)
        assert.equal(await ticket.getAttribute('href'), '#/dates/' + day(0))
        assert.equal(await page.evaluate(() => history.state.diaryDay), day(0))
        await retry.click()
      }
      await page.evaluate(() => {
        const prototype = HTMLCanvasElement.prototype
        const get = prototype.getContext
        prototype.getContext = function (...args) {
          if (this.closest('.train-breath')) {
            prototype.getContext = get
            return null
          }
          return get.apply(this, args)
        }
      })
      await button('呵一口气').click()
      await recover()
      await get('.train-fog-tools button:first-child:focus').waitFor()
      await glass.dispatchEvent('contextlost')
      await recover()
    } else await button('呵一口气').click()
    await get('.train-fog-tools button:first-child:focus').waitFor()
    // Only the procedural haze is sampled. No visitor image is on this canvas.
    const alpha = () =>
      glass.evaluate((c) => c.getContext('2d').getImageData(c.width * 0.5, c.height * 0.45, 1, 1).data[3])
    assert((await alpha()) > 120)
    await drag(glass, 0.23, 0.77)
    assert((await alpha()) < 40)
    // A browser can center a focused tool while the photo is folded away.
    // The drawing and the landscape must stay in their shared window.
    await button('重画').evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    assert.equal(await get('.train-window').evaluate((el) => el.scrollTop), 0)
    await button('重画').click()
    assert((await alpha()) > 120)
    if (mobile) {
      await rotate(height, width)
      await drag(glass, 0.23, 0.77)
      assert((await alpha()) < 40)
      await rotate(width, height)
      await get('.train-breath span:not([hidden])').waitFor()
    }
    await button('画颗心').press('Enter')
    await get('.train-breath span[hidden]').waitFor({ state: 'attached' })
    await page.keyboard.press('Escape')
    await get('.train-fog-key:focus').waitFor()
    await page.keyboard.press('Escape')
    await get('.train:not([data-bare]) .train-stack:not([inert])').waitFor()
    assert.equal(await glass.count(), 0)
  }
  const scene = (path) => get('.scene-links a[href="#/dates' + path + '"]').click()
  try {
    await page.goto(base + '?days=' + days + '#/dates/train', { waitUntil: 'domcontentloaded' })
    await at(0)
    await page.evaluate(() => document.fonts.ready)
    await fits()
    if (days === 1) {
      assert.equal(await get('.train-stops').count(), 0)
      await get('main').press('Space')
      await page.keyboard.press('ArrowRight')
      await at(0)
      assert.equal(await get('.train[data-running]').count(), 0)
    } else await trip()
    const n = days === 1 ? 0 : 4
    await button('夜色').click()
    await get('.train[data-night]').waitFor()
    await fog()
    await at(n)
    await shown.click()
    await get('.pv-heading strong')
      .filter({ hasText: '样片 ' + n + '-1' })
      .waitFor()
    await page.keyboard.press('ArrowRight')
    await get('.pv-heading strong')
      .filter({ hasText: '样片 ' + n + '-2' })
      .waitFor()
    await page.goBack()
    await get('dialog.pv').waitFor({ state: 'detached' })
    await at(n)
    await fits()
    await ticket.click()
    await get('.ar-day-head time[datetime="' + day(n) + '"]').waitFor()
    assert.equal(await get('.ar-back').getAttribute('href'), '#/dates/train')
    if (mobile) {
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.goBack()
    } else await get('.ar-back').click()
    await at(n)
    await get('.train[data-night]').waitFor()
    await fits()
    if (days > 1 && days < 100) {
      const link = '[aria-current][href="#/dates/' + day(n) + '"]'
      await scene('/year')
      await get('.date-stamp' + link).waitFor()
      await scene('/calendar')
      await get('.ar-preview' + link).waitFor()
      await scene('')
      await get('.dial-day').waitFor()
      assert.equal(await get('.dial-jump select').inputValue(), day(n))
      await scene('/train')
      await at(n)
    }
    await fits()
    assert.deepEqual(errors, [])
    console.log('Train passed', width, height, reducedMotion, days, days === 1 ? 'day' : 'days')
  } catch (error) {
    console.error({ width, height, reducedMotion, days, fragment: new URL(page.url()).hash, errors })
    throw error
  } finally {
    await page.close()
  }
}
let browser
try {
  await app.listen()
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const motion of ['no-preference', 'reduce']) {
    await run(browser, 1440, 900, motion, motion === 'reduce' ? 1204 : 12)
    await run(browser, 390, 844, motion, motion === 'reduce' ? 1204 : 12)
  }
  await run(browser, 320, 568, 'reduce', 1)
  await run(browser, 568, 320, 'reduce', 12)
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
