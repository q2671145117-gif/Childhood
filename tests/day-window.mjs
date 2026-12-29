// Local demonstration files only. Give every exposure its own uncached URL
// so an unwanted request during a short-lived layout is counted too.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const cacheDir = await mkdtemp(join(tmpdir(), 'day-window-'))
const fixture = `
const samples = seed.filter(p => p.id.startsWith('h')).sort((a, b) => a.id.localeCompare(b.id))
seed.splice(0, seed.length, ...Array.from({length: 5000}, (_, i) => {
  const base = location.origin + '/prints/' + i + '/'
  const src = base + 'display.webp', thumb = base + 'thumb.webp'
  return {...samples[i % samples.length], id: 'frame-' + i, title: '样片 ' + i, date: '2025-12-31',
    category: i % 2 ? 'kids' : 'teacher', child: '', src, thumb, cloud: true, published: true,
    metadata:{srcSet: thumb + ' 480w, ' + src + ' 1672w'}}
}))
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
      name: 'day-samples',
      enforce: 'pre',
      transform(code, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return code + '\n' + fixture
      },
    },
  ],
})
const files = await Promise.all(
  [1, 2, 3, 4, 5].map(async (n) => ({
    thumb: await readFile('public/photos/h' + n + '-t.webp'),
    display: await readFile('public/photos/h' + n + '.webp'),
  })),
)

async function check(browser, width, height, saveData) {
  const mobile = width === 390
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    reducedMotion: mobile ? 'reduce' : 'no-preference',
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(12000)
  const root = app.resolvedUrls.local[0]
  const requests = [],
    errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((saveData) => {
    Object.defineProperty(navigator, 'connection', {
      value: { effectiveType: saveData ? '4g' : '3g', saveData },
    })
    if (!history.state) history.replaceState({ dayCompact: true }, '')
  }, saveData)
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (!url.startsWith(root)) {
      errors.push('Unexpected remote request')
      return route.abort()
    }
    const m = /^\/prints\/(\d+)\/(thumb|display)\.webp$/.exec(new URL(url).pathname)
    if (!m) return route.continue()
    requests.push(Number(m[1]))
    return route.fulfill({
      body: files[Number(m[1]) % files.length][m[2]],
      headers: { 'Cache-Control': 'no-store' },
      contentType: 'image/webp',
    })
  })
  const get = (s) => page.locator(s)
  const tile = (i) => get('.day-row [data-number="' + i + '"]')
  const developed = async () => {
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll('.day-row img')]
      return images.length && images.every((el) => el.naturalWidth && el.hasAttribute('data-on'))
    })
    const sheet = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('.day-row')]
      const bounds = document.querySelector('.ar-contact').getBoundingClientRect()
      const first = rows[0].getBoundingClientRect()
      const last = rows.at(-1).getBoundingClientRect()
      const tiles = [...document.querySelectorAll('.day-row button')]
      const visible = tiles.filter((el) => {
        const r = el.getBoundingClientRect()
        return r.top < innerHeight && r.bottom > 0
      })
      return {
        ids: tiles.map((el) => Number(el.dataset.number)),
        visible: visible.length,
        near: first.bottom >= 0 && last.top < innerHeight * (scrollY ? 1.33 : 1.12),
        covered:
          first.top <= Math.max(0, bounds.top) + 8 && last.bottom >= Math.min(innerHeight, bounds.bottom) - 8,
        top: scrollY,
      }
    })
    assert(sheet.covered)
    assert(sheet.visible > 0)
    assert.equal(await get('.day-row button[tabindex="0"]').count(), 1)
    return sheet
  }
  const budget = async () => {
    const sheet = await developed()
    assert.deepEqual(
      requests.toSorted((a, b) => a - b),
      sheet.ids,
    )
    assert(sheet.near, 'Unnecessary prints outside the viewport')
    return requests.length + '/' + sheet.visible
  }
  const stored = () => page.waitForFunction(() => scrollY > 0 && Math.abs(history.state?.y - scrollY) < 2)
  const leave = async () => {
    await get('.lookup').click()
    await get('.finder-input').waitFor()
    await get('.ar-contact').waitFor({ state: 'detached' })
  }
  const backTo = async (index, id) => {
    await page.goBack()
    await tile(index).waitFor()
    const restored = await developed()
    const box = await tile(index).boundingBox()
    const toolbar = await get('.day-tools').boundingBox()
    assert(box.y + box.height > toolbar.y + toolbar.height && box.y < page.viewportSize().height)
    if (id !== undefined) {
      assert.equal(await ruler.inputValue(), String(index))
      assert.equal(await tile(index).locator('img').getAttribute('data-print-source'), 'frame-' + id)
      assert.equal(await tile(index).getAttribute('tabindex'), '0')
    }
    const state = await page.evaluate(() => history.state)
    assert(Math.abs(state.y - restored.top) < 2)
    assert(!/frame-|样片/.test(JSON.stringify(state)))
    return restored
  }
  const ruler = get('.day-track input')
  try {
    await page.goto(root + '#/dates/2025-12-31', { waitUntil: 'domcontentloaded' })
    await get('.ar-contact[data-dense=true]').waitFor()
    const opened = await budget()
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * 0.45))
    await stored()
    const middle = await developed()
    requests.length = 0
    await page.reload({ waitUntil: 'domcontentloaded' })
    const restored = await budget()
    assert(Math.abs((await page.evaluate(() => scrollY)) - middle.top) < 2)

    // Watch the mounted rows while moving and reversing in the same visit.
    if (mobile && engine === 'chromium') {
      const touch = await page.context().newCDPSession(page)
      const pinch = async (distances) => {
        for (const [step, distance] of distances.entries())
          await touch.send('Input.dispatchTouchEvent', {
            type: step ? 'touchMove' : 'touchStart',
            touchPoints: [
              { id: 0, x: 180 - distance, y: 420 },
              { id: 1, x: 180 + distance, y: 420 },
            ],
          })
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      }
      await pinch([40, 52, 64, 76, 88, 100])
      await page.waitForFunction(() => visualViewport.scale > 1.1)
      await developed()
      await pinch([135, 115, 95, 75, 55, 35, 15])
      await page.waitForFunction(() => visualViewport.scale <= 1.02)
      const before = await page.evaluate(() => scrollY)
      for (let i = 0; i <= 12; i++)
        await touch.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: [{ x: 194, y: 714 - i * 20 }],
        })
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await touch.detach()
      await page.waitForFunction((before) => scrollY > before + 120, before)
      await stored()
      await developed()
    }
    requests.length = 0
    const prior = await page.evaluate(() => scrollY)
    for (const dy of [80, 120, 220, -80, -120, -220]) {
      const y = await page.evaluate(() => scrollY)
      if (mobile && engine === 'webkit') await page.evaluate((dy) => scrollBy(0, dy), dy)
      else await page.mouse.wheel(0, dy)
      await page.waitForFunction((target) => Math.abs(scrollY - target) < 2, y + dy)
      await stored()
      await developed()
    }
    assert(Math.abs((await page.evaluate(() => scrollY)) - prior) < 2)
    assert.equal(new Set(requests).size, requests.length, 'Reloaded nearby prints during a reversal')

    const rect = await ruler.boundingBox()
    requests.length = 0
    await page.mouse.click(rect.x + rect.width * 0.71, rect.y + rect.height / 2)
    await get('.day-row [data-located]').waitFor()
    const index = Number(await ruler.inputValue())
    assert(index > 3000)
    const landed = await developed()
    assert(
      requests.every((i) => landed.ids.includes(i)),
      'Jump fetched intermediate rows',
    )
    assert(landed.near)
    await tile(index).focus()
    await page.keyboard.press('ArrowRight')
    await tile(index + 1)
      .and(get(':focus'))
      .waitFor()
    await page.keyboard.press('Enter')
    await get('.pv [data-slot="0"] .pv-loaded').waitFor()
    await page.goBack()
    await get('dialog.pv').waitFor({ state: 'detached' })
    assert.equal((await developed()).top, landed.top)

    if (mobile && !saveData) {
      // The same visit must preserve both a precise keyboard selection and
      // the row under the reader's finger after a subsequent manual scroll.
      await leave()
      await page.setViewportSize({ width: height, height: width })
      requests.length = 0
      const turned = await backTo(index + 1, index + 1)
      assert(
        requests.every((i) => turned.ids.includes(i)),
        'Rotation loaded stale portrait rows',
      )
      await page.evaluate(() => scrollBy(0, 754))
      await stored()
      const center = Number(await ruler.inputValue())
      assert(center > index + 1)
      await leave()
      await page.setViewportSize({ width, height })
      await backTo(center)
    }

    const current = Number(await ruler.inputValue())
    requests.length = 0
    await get('.day-density').click()
    await get('.ar-contact[data-dense=false]').waitFor()
    await tile(current).waitFor()
    const roomy = await developed()
    assert(
      requests.every((i) => roomy.ids.includes(i)),
      'Density loaded unrelated prints',
    )
    if (mobile)
      await page.waitForFunction(() =>
        [...document.querySelectorAll('.day-row img')].every((img) =>
          img.currentSrc.endsWith('display.webp'),
        ),
      )
    await tile(current).press('End')
    await tile(4999).and(get(':focus')).waitFor()
    await developed()
    await page.keyboard.press('Home')
    await tile(0).and(get(':focus')).waitFor()
    await developed()
    if (mobile && saveData) {
      // Scope is local to this history entry. Exercise a neighbouring and
      // then the selected print being withdrawn from the synthetic catalogue.
      const scope = get('.day-scope button')
      await scope.last().click()
      await get('.day-track input[max="2499"]').waitFor()
      const track = await ruler.boundingBox()
      await page.mouse.click(track.x + track.width * 0.58, track.y + track.height / 2)
      const chosen = Number(await ruler.inputValue())
      const id = chosen * 2 + 1
      assert(chosen > 1000)
      const same = await developed()
      await leave()
      assert.equal((await backTo(chosen, id)).top, same.top)
      const withdraw = (n) =>
        page.evaluate(async (n) => {
          const { saveLocal } = await import('/src/local.ts')
          await saveLocal({ ids: ['frame-' + n], patch: { deleted: true } })
        }, n)
      await leave()
      await withdraw(1)
      await page.setViewportSize({ width: height, height: width })
      await backTo(chosen - 1, id)
      assert.equal(await scope.last().getAttribute('aria-pressed'), 'true')
      await leave()
      await withdraw(id)
      await page.setViewportSize({ width, height })
      await backTo(chosen - 1, id + 2)
      await scope.first().click()
      await get('.day-track input[max="4997"]').waitFor()
      assert.equal(await page.evaluate(() => scrollY), 0)
      assert.equal(await ruler.inputValue(), '0')
    }
    if (!saveData) {
      await page.goto(root + '#/find')
      await get('.finder-input').fill('样片 4849')
      await get('.contact [data-place="0"]').click()
      await get('dialog.pv[data-print-id="frame-4849"] [data-slot="0"] .pv-loaded').waitFor()
      await page.keyboard.press('i')
      await get('.pv-date a').waitFor()
      requests.length = 0
      await get('.pv-date a').click()
      await tile(4849).and(get(':focus')).waitFor()
      const returned = await developed()
      assert(returned.top > middle.top)
      assert.equal(await ruler.inputValue(), '4849')
      assert(requests.length > 0 && Math.min(...requests) > 4700, 'date link developed unrelated rows')
      assert.equal(await page.evaluate(() => history.state.dayPick), undefined)
      await tile(4849).press('Enter')
      await get('dialog.pv .pv-loaded').first().waitFor()
      await page.keyboard.press('ArrowRight')
      await get('dialog.pv[data-print-id="frame-4850"]').waitFor()
      await page.keyboard.press('i')
      await get('.pv-date a').click()
      await tile(4850).and(get(':focus')).waitFor()
      assert.equal(await ruler.inputValue(), '4850')
      if (mobile) {
        // A reflow can move a focused print to a different row (and DOM
        // parent). Continue on the same print without taking over the tools.
        const portrait = (await developed()).top
        await page.setViewportSize({ width: height, height: width })
        await page.waitForFunction((y) => Math.abs(scrollY - y) > 1000, portrait)
        await developed()
        assert(await tile(4850).evaluate((el) => document.activeElement === el))
        assert.equal(await ruler.inputValue(), '4850')
        await page.keyboard.press('ArrowRight')
        await tile(4851).and(get(':focus')).waitFor()
        await page.keyboard.press('ArrowLeft')
        await tile(4850).and(get(':focus')).waitFor()
        await ruler.focus()
        await page.setViewportSize({ width, height })
        await page.waitForFunction((y) => Math.abs(scrollY - y) < 2, portrait)
        await developed()
        assert(await ruler.evaluate((el) => document.activeElement === el))
        await tile(4850).focus()

        // Behind a viewer the sheet reflows, but normal scroll saves are
        // suspended. Closing and reloading must use the new orientation.
        await page.keyboard.press('Enter')
        await get('dialog.pv[data-print-id="frame-4850"] .pv-loaded').first().waitFor()
        await page.setViewportSize({ width: height, height: width })
        await page.waitForFunction((y) => Math.abs(scrollY - y) > 1000, portrait)
        assert(await get('dialog.pv').evaluate((el) => el.contains(document.activeElement)))
        requests.length = 0
        await page.goBack()
        await get('dialog.pv').waitFor({ state: 'detached' })
        await page.evaluate(() => new Promise(requestAnimationFrame))
        await stored()
        const landscape = (await developed()).top
        assert.equal(await ruler.inputValue(), '4850')
        assert(
          requests.every((i) => Math.abs(i - 4850) < 50),
          'Viewer return loaded the wrong rows',
        )
        await page.reload({ waitUntil: 'domcontentloaded' })
        assert.equal((await developed()).top, landscape)
        await tile(4850).waitFor()
      }
    }
    assert.deepEqual(errors, [])
    console.log(engine, width, saveData ? 'SaveData' : '3G', 'requested/visible', { opened, restored })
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
