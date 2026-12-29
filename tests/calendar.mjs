// node tests/calendar.mjs [--screenshots] · isolated, synthetic shooting days.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const fixture = `
const prints=seed.slice()
const edition=[]
for (const [day,size] of [['2026-04-30',3],['2026-04-18',8],['2026-04-05',5005],['2026-02-09',3],['2025-01-18',1]]) {
  for(let i=0;i<size;i++) {
    const p = prints[i%prints.length]
    edition.push({...p,id:day+'-'+i, date:day, title:'测试样片 '+(i+1), category:i<5?'teacher':'kids', child:'',caption:'',published:true,thumb:p.thumb+'?frame='+i})
  }
}
seed.splice(0,seed.length,...edition)
defaults.covers=seed.slice(0,5).map(p=>p.id)
`
const server = await createServer({
  mode: 'test',
  cacheDir: 'node_modules/.vite-calendar',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
  plugins: [
    {
      name: 'sample-days',
      enforce: 'pre',
      transform(source, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return source + '\n' + fixture
      },
    },
  ],
})
async function run(browser, width, height, reducedMotion) {
  const mobile = width < 800
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion,
  })
  const app = server.resolvedUrls.local[0]
  const errors = []
  const requests = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(8000)
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (!url.startsWith(app)) {
      errors.push('unexpected network request')
      return route.abort()
    }
    if (url.includes('?frame=')) requests.push(url)
    return route.continue()
  })
  const touch = await page.context().newCDPSession(page)
  async function gesture(el, from, to, hold) {
    const r = await el.boundingBox()
    const point = (fraction) => ({ x: r.x + r.width * fraction, y: r.y + r.height * 0.5 })
    const steps = 5
    if (!mobile) {
      await page.mouse.move(point(from).x, point(from).y)
      await page.mouse.down()
      await page.mouse.move(point(to).x, point(to).y, { steps })
    } else {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(from)] })
      for (let i = 1; i <= steps; i++)
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [point(from + ((to - from) * i) / steps)],
        })
    }
    if (hold) await hold(steps + 1)
    if (!mobile) await page.mouse.up()
    else await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const one = (s) => page.locator(s).first()
  const snap = async (stage) => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    if (process.argv.includes('--screenshots') && reducedMotion === 'no-preference')
      await page.screenshot({ path: '/tmp/dates-' + width + '-' + stage + '.png' })
  }
  const month = one('.ar-month select')
  const where = () => new URL(page.url()).hash
  try {
    await page.goto(app + '#/dates/calendar')
    await one('.ar-stream').waitFor()
    await page.evaluate(() => document.fonts.ready)
    if (mobile) await one('.ar-expand').click()
    await one('.ar-days').waitFor()
    if (mobile) {
      await gesture(one('.ar-days'), 0.2, 0.8)
      await page.waitForFunction(() => document.querySelector('.ar-month select').value === '2026-02')
      assert.equal(where(), '#/dates/calendar')
      await page.waitForTimeout(450)
      await gesture(one('.ar-days'), 0.8, 0.2)
      await page.waitForFunction(() => document.querySelector('.ar-month select').value === '2026-04')
    } else {
      await one('.ar-days a').hover()
      await one('.calendar-print img').waitFor()
      assert.equal(await one('.calendar-print time').getAttribute('datetime'), '2026-04-05')
      await page.mouse.move(5, 5)
    }
    await one('.ar-days a').focus()
    await page.keyboard.press('ArrowRight')
    await one('.ar-days a[data-day="18"]:focus').waitFor()
    await one('.calendar-print img').waitFor()
    await page.waitForTimeout(350)
    await snap('calendar')
    await page.keyboard.press('PageUp')
    await one('.ar-days a[data-day="9"]:focus').waitFor()
    assert.equal(await month.inputValue(), '2026-02')
    await page.keyboard.press('PageDown')
    await one('.ar-days a[data-day="5"]:focus').waitFor()
    await page.keyboard.press('Enter')
    await one('.ar-contact button').waitFor()
    assert.equal(where(), '#/dates/2026-04-05')
    await one('.day-scope button:last-child').click()
    const slider = page.getByRole('slider', { name: '定位当天照片' })
    await slider.waitFor()
    assert.equal(await slider.getAttribute('max'), '4999')
    await page.waitForTimeout(750)
    await snap('day')
    const scrollY = await page.evaluate(() => window.scrollY)
    const count = requests.length
    const track = await slider.boundingBox()
    let preview
    await gesture(slider, 0.11, 0.7, async (points) => {
      await one('.day-sample img').waitFor()
      assert.equal(await page.evaluate(() => window.scrollY), scrollY)
      preview = Number(await slider.inputValue())
      const hand = await one('.day-track > i').boundingBox()
      assert(Math.abs(hand.x + hand.width / 2 - track.x - track.width * 0.7) < 4)
      // A slow browser can pause long enough at every point to request its
      // thumbnail, but traversing the roll must not load any intervening rows.
      assert(requests.length - count <= points)
      await snap('drag')
    })
    await one('[data-located]').waitFor()
    const position = Number(await slider.inputValue())
    assert.equal(position, preview)
    assert.equal(await one('[data-located]').getAttribute('data-number'), String(position))
    await page.waitForTimeout(400)
    await snap('land')
    const atPosition = async () => {
      await page.waitForFunction((n) => {
        const el = document.querySelector('.day-row button[data-number="' + n + '"]')
        return (
          el &&
          el.getBoundingClientRect().top < innerHeight * 0.85 &&
          el.getBoundingClientRect().bottom > innerHeight * 0.2
        )
      }, position)
      assert((await page.locator('.ar-contact button').count()) < 220)
    }
    await atPosition()
    await one('.day-density').click()
    await atPosition()
    assert.equal(Number(await slider.inputValue()), position)
    await page.waitForFunction(() => Math.abs(history.state.y - scrollY) < 2)
    await page.reload()
    await one('.day-density[aria-pressed="true"]').waitFor()
    await atPosition()
    await slider.press('End')
    await one('[data-number="4999"][data-located]').waitFor()
    await slider.press('ArrowLeft')
    await one('[data-number="4998"][data-located]').waitFor()
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await one('.day-postcard img').waitFor()
    await snap('end')
    await one('.day-end a').click()
    await one('.ar-day-head time[datetime="2026-02-09"]').waitFor()
    assert.equal(await slider.count(), 0)
    await one('.ar-back').click()
    await one('.ar-calendar').waitFor()
    assert.equal(await month.inputValue(), '2026-04')
    const visit = one('.ar-preview[href="#/dates/2026-04-18"]')
    const frame = visit.locator('.ar-frame')
    const thumb = (i) => frame.locator('img[data-print-source="2026-04-18-' + i + '"]')
    await frame.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await thumb(0).waitFor()
    await page.waitForFunction(
      (el) => {
        const r = el.getBoundingClientRect()
        return el.contains(document.elementFromPoint(r.x + r.width * 0.94, r.y + r.height / 2))
      },
      await frame.elementHandle(),
    )
    if (mobile) await gesture(frame, 0.2, 0.8)
    else {
      const rect = await frame.boundingBox()
      await frame.hover({ position: { x: rect.width * 0.96, y: rect.height / 2 } })
    }
    await thumb(7).waitFor()
    const before = await page.evaluate(() => scrollY)
    await snap('preview')
    if (mobile) await frame.tap()
    else {
      await page.mouse.down()
      await page.mouse.up()
    }
    await one('[data-number="7"][data-located] img[data-print-source="2026-04-18-7"]').waitFor()
    assert.equal(where(), '#/dates/2026-04-18')
    await snap('preview-land')
    await page.goBack()
    await thumb(7).waitFor()
    await page.waitForFunction((y) => Math.abs(y - scrollY) < 3, before)
    assert.deepEqual(await page.evaluate(() => history.state.diarySample), { day: '2026-04-18', at: 7 })
    await visit.press('ArrowLeft')
    await thumb(6).waitFor()
    await visit.press('Enter')
    await one('[data-number="6"][data-located]').waitFor()
    await page.goBack()
    await thumb(6).waitFor()
    await visit.locator('.ar-date-info').click()
    await one('.ar-day-head time[datetime="2026-04-18"]').waitFor()
    assert.equal(await one('[data-located]').count(), 0)
    await page.goBack()
    await thumb(6).waitFor()
    if (mobile) {
      assert.equal(await one('.ar-expand').getAttribute('aria-expanded'), 'true')
      await one('.ar-days a[data-day="30"]').tap()
      await one('.ar-day-head time[datetime="2026-04-30"]').waitFor()
    }
    assert.deepEqual(errors, [])
    console.log('拍摄日检查通过', width, reducedMotion)
  } catch (e) {
    console.error({ width, reducedMotion, fragment: where(), errors })
    throw e
  } finally {
    await page.close()
  }
}
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const motion of ['no-preference', 'reduce']) {
    await run(browser, 1440, 900, motion)
    await run(browser, 390, 844, motion)
  }
} finally {
  await browser?.close()
  await server.close()
}
