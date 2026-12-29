// node tests/sheet-window.mjs [chromium|webkit]. Only synthetic dates and local demo prints.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.argv[2] || 'chromium'
const cacheDir = await mkdtemp(join(tmpdir(), 'tray-sheets-'))
const fixture = `
const prints = ['p1', 'p5'].map(id => seed.find(p => p.id === id))
const days = Array.from({length: 1826}, (_, d) => new Date(Date.UTC(2025,11,31-d)).toISOString().slice(0,10))
seed.length = 0
for (let i = 0; i < 50000; i++) {
  const p = prints[Number(i % 3 !== 0)]
  seed.push({...p, id:'sample-'+i, title:'样片 '+i, child:'', caption:'',
    category:i%2?'kids':'teacher', date:days[Math.floor(i/28)], thumb:p.thumb+'?proof='+i})
}
defaults.covers = []
`
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'sheet-samples',
      enforce: 'pre',
      transform(code, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return code + '\n' + fixture
      },
    },
  ],
})

async function check(browser, width, height, saveData) {
  const mobile = width < 800
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    reducedMotion: mobile ? 'no-preference' : 'reduce',
    serviceWorkers: 'block',
  })
  const root = app.resolvedUrls.local[0]
  const requests = [],
    errors = []
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((saveData) => {
    Object.defineProperty(navigator, 'connection', {
      value: { saveData, effectiveType: saveData ? '4g' : '3g' },
    })
  }, saveData)
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (!url.startsWith(root)) {
      errors.push('Unexpected remote request')
      return route.abort()
    }
    const id = new URL(url).searchParams.get('proof')
    if (id !== null) requests.push(Number(id))
    return route.continue()
  })
  const get = (s) => page.locator(s)
  const sheet = get('.index-viewport')
  const tile = (i) => get('.contact [data-place="' + i + '"]')
  const top = () => sheet.evaluate((s) => s.scrollTop)
  async function developed() {
    // The old rows can still cover a short scroll before the next frame
    // commits the new leading edge. Wait for that update before sampling.
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    await page.waitForFunction(() => {
      const box = document.querySelector('.index-viewport')?.getBoundingClientRect()
      const sheet = document.querySelector('.contact')?.getBoundingClientRect()
      const rows = document.querySelectorAll('.contact-line')
      return (
        box &&
        sheet &&
        rows.length &&
        rows[0].getBoundingClientRect().top <= Math.max(box.top, sheet.top) + 13 &&
        rows[rows.length - 1].getBoundingClientRect().bottom >= Math.min(box.bottom, sheet.bottom) - 13 &&
        [...document.querySelectorAll('.contact img')].every((img) => img.complete && img.naturalWidth)
      )
    })
    const state = await sheet.evaluate((el) => {
      const bounds = el.getBoundingClientRect()
      const buttons = [...el.querySelectorAll('[data-place]')]
      const visible = buttons.filter((b) => {
        const r = b.getBoundingClientRect()
        return r.top < bounds.bottom && r.bottom > bounds.top
      })
      return {
        ids: buttons.map((b) => Number(b.querySelector('img').dataset.printSource.slice(7))),
        visible: visible.length,
        middle: Number(visible[Math.floor(visible.length / 2)].dataset.place),
        top: el.scrollTop,
      }
    })
    assert.equal(await get('.contact [tabindex="0"]').count(), 1)
    return state
  }
  async function jump(fraction) {
    requests.length = 0
    await sheet.evaluate((el, fraction) => (el.scrollTop = el.scrollHeight * fraction), fraction)
    const view = await developed()
    assert(
      requests.length > 0 && requests.every((i) => view.ids.includes(i)),
      'Jump requested unrelated photos',
    )
    assert(view.ids.length <= view.visible * 1.45, 'Jump requested another screen of photos')
    console.log(
      width,
      saveData ? 'Save-Data' : '3G',
      fraction,
      requests.length,
      'requested for',
      view.visible,
      'visible',
    )
    return view
  }
  try {
    await page.goto(root + '#/find', { waitUntil: 'domcontentloaded' })
    await get('.index-count b').filter({ hasText: '50000' }).waitFor()
    const opening = await developed()
    assert.equal(opening.ids.length, requests.length)
    const first = await jump(0.55)
    requests.length = 0
    await get('[aria-label="紧凑排列"]').click()
    await get('.contact.dense').waitFor()
    await tile(first.middle).waitFor()
    const denser = await developed()
    assert(
      requests.every((i) => denser.ids.includes(i)),
      'Density switch fetched the old offset',
    )
    const middle = await jump(0.76)
    // A slow glance through half a row is not a fling. Its distance must
    // not accumulate across animation frames where React skips a redraw.
    if (engine === 'chromium') {
      requests.length = 0
      await sheet.evaluate(async (el) => {
        for (let i = 0; i < 48; i++) {
          await new Promise(requestAnimationFrame)
          el.scrollTop += 1
        }
      })
      const slow = await developed()
      assert(slow.ids.length <= slow.visible * 1.4, 'Tiny scrolls expanded to another screen')
      assert(requests.length <= 12, 'Tiny scrolls loaded more than one new row')
    }
    if (mobile) {
      for (const [w, h] of [
        [height, width],
        [width, height],
      ]) {
        requests.length = 0
        await page.setViewportSize({ width: w, height: h })
        await page.waitForFunction((w) => innerWidth === w, w)
        await tile(middle.middle).waitFor()
        await developed()
        assert(
          requests.every((i) => Math.abs(i - middle.middle) < 110),
          'Rotation requested unrelated photos',
        )
      }
    }

    // A rapid reversal must keep the visible rows and their existing images.
    const box = await sheet.boundingBox()
    if (mobile && engine === 'chromium') {
      const before = await top()
      const touch = await page.context().newCDPSession(page)
      for (let step = 0; step < 12; step++) {
        await touch.send('Input.dispatchTouchEvent', {
          type: step ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: 180, y: box.y + box.height - 55 - step * 26 }],
        })
      }
      // Keep the finger still before release so the next scroll starts at rest.
      await developed()
      await page.waitForTimeout(150)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await touch.detach()
      assert((await top()) > before + 120)
      await developed()
    }
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    requests.length = 0
    for (const delta of [95, 180, 248, -95, -180, -248]) {
      const before = await top()
      if (mobile && engine === 'webkit') await sheet.evaluate((el, y) => el.scrollBy(0, y), delta)
      else await page.mouse.wheel(0, delta)
      await page.waitForFunction(
        (y) => Math.abs(document.querySelector('.index-viewport').scrollTop - y) < 2,
        before + delta,
      )
      await developed()
    }
    assert.equal(new Set(requests).size, requests.length, 'Reversal reloaded a nearby thumbnail')
    const ruler = get('.index-ruler input')
    const track = await get('.index-ruler').boundingBox()
    const x = track.x + track.width / 2
    const start = await top()
    requests.length = 0
    await page.mouse.move(x, track.y + 20)
    await page.mouse.down()
    await page.mouse.move(x, track.y + track.height * 0.21, { steps: 8 })
    await get('.ruler-post').waitFor()
    assert.equal(await top(), start)
    assert.deepEqual(requests, [], 'Ruler preview loaded intermediate rows')
    await page.mouse.up()
    await get('.contact [aria-current]').waitFor()
    const landed = await developed()
    assert(landed.middle > 6000 && landed.middle < 15000)
    assert(
      requests.every((i) => landed.ids.includes(i)),
      'Ruler release requested intermediate rows',
    )
    await ruler.press('End')
    await tile(49999).waitFor()
    await ruler.press('Enter')
    await tile(49999).and(get(':focus')).waitFor()
    await page.keyboard.press('Home')
    await tile(0).and(get(':focus')).waitFor()
    await page.keyboard.press('ArrowDown')
    await get('.contact [aria-current]:focus:not([data-place="0"])').waitFor()
    await developed()

    await get('.finder-input').fill('样片')
    await get('.pick-key').click()
    await get('.pick-strip').waitFor()
    const chosen = await jump(0.36)
    await tile(chosen.middle).click()
    const bookmark = await top()
    await get('.pick-strip a').click()
    await get('.screen-print').waitFor()
    requests.length = 0
    await get('.screen-head a').click()
    await get('.pick-strip').waitFor()
    await tile(chosen.middle).and(get('[aria-pressed=true]')).waitFor()
    const returned = await developed()
    assert(Math.abs(returned.top - bookmark) < 2)
    assert.equal(await get('.finder-input').inputValue(), '样片')
    assert(
      requests.every((i) => returned.ids.includes(i)),
      'Returning requested the head of the roll',
    )
    requests.length = 0
    await page.reload({ waitUntil: 'domcontentloaded' })
    await get('.contact.dense').waitFor()
    assert.equal((await developed()).top, 0)
    assert.equal(await get('.pick-strip').count(), 0)
    assert.equal(await get('.finder-input').inputValue(), '')
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}

let browser
try {
  await app.listen()
  browser = await { chromium, webkit }[engine].launch(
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
  for (const saveData of [false, true]) {
    await check(browser, 390, 844, saveData)
    await check(browser, 1440, 900, saveData)
  }
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
