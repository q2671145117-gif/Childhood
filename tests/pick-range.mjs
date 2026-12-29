// PLANE_BROWSER=firefox node tests/pick-range.mjs. Only synthetic dates and local demo prints.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const cacheDir = await mkdtemp(join(tmpdir(), 'pick-range-'))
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

async function check(browser, width, height) {
  const mobile = width < 800
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile && engine !== 'firefox',
    hasTouch: mobile,
    reducedMotion: mobile ? 'no-preference' : 'reduce',
    serviceWorkers: 'block',
  })
  const root = app.resolvedUrls.local[0],
    errors = [],
    loads = []
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'connection', { value: { saveData: true, effectiveType: '3g' } }),
  )
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (!url.startsWith(root)) {
      errors.push('Remote request')
      return route.abort()
    }
    if (url.includes('?proof=')) loads.push(url)
    return route.continue()
  })
  const get = (s) => page.locator(s)
  const place = (i) => get('.contact [data-place="' + i + '"]')
  const click = (i) => (mobile ? place(i).tap() : place(i).click())
  const button = (s) => get('.range-' + s)
  const visit = () =>
    page.evaluate(async () => {
      const { tray } = await import('/src/selection.ts')
      const order = tray.read()
      return order.length < 32 ? [...order] : [order.length, order[0], order.at(-1)]
    })
  const shoot = async (tag) => {
    if (process.env.CHECK_ART)
      await page.screenshot({
        path: join(process.env.CHECK_ART, 'range-' + engine + '-' + width + '-' + tag + '.jpg'),
        quality: 95,
      })
  }
  const controls = async (tag) => {
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll('.pick-strip')).every((el) => el.getAnimations().length === 0),
    )
    await shoot(tag)
    const state = await get('.pick-strip').evaluate((el) => {
      const keys = Array.from(el.querySelectorAll('a,button'))
      return [
        el.scrollWidth > innerWidth + 1,
        ...keys
          .filter((b) => {
            const r = b.getBoundingClientRect()
            return (
              r.left < -1 ||
              r.right > innerWidth + 1 ||
              r.bottom > innerHeight + 1 ||
              r.width < 20 ||
              !b.contains(document.elementFromPoint(r.x + r.width * 0.5, r.y + r.height * 0.5))
            )
          })
          .map((b) => [b.className, b.getBoundingClientRect().toJSON()]),
      ]
    })
    assert.deepEqual(state, [false], tag + ': ' + JSON.stringify(state))
    assert(
      (await page.evaluate(() => document.documentElement.scrollWidth)) <= page.viewportSize().width + 1,
      tag + ' extends the viewport',
    )
  }
  try {
    await page.goto(root + '#/find/pick')
    await place(0).waitFor()
    const rank = get('.pick-count b')
    const key = button('key')
    await key.waitFor()
    const snapshot = Array.from({ length: 6 }, (_, i) => 'sample-' + i)
    await click(1)
    await key.click()
    await click(4)
    await click(0)
    await controls('confirm')
    assert.deepEqual(await visit(), [snapshot[1]])
    assert.equal(await get('.contact [data-range]').count(), 5)
    assert.match(await button('in').getAttribute('aria-label'), /4/)
    assert.match(await button('out').getAttribute('aria-label'), /1/)
    await button('in').click()
    await controls('reverse')
    assert.equal(await rank.textContent(), '5')
    assert.deepEqual(
      await visit(),
      [1, 4, 3, 2, 0].map((i) => snapshot[i]),
    )
    assert.equal(await key.evaluate((e) => e === document.activeElement), true)
    await button('undo').click()
    assert.deepEqual(await visit(), [snapshot[1]])
    await place(2).click()
    await place(0).click({ modifiers: ['Shift'] })
    await button('out').click()
    assert.deepEqual(await visit(), [])
    await controls('removed')
    await button('undo').click()
    assert.deepEqual(await visit(), ['sample-1', 'sample-2'])
    await key.focus()
    await key.press('Enter')
    await get('.contact button:focus').waitFor()
    await page.keyboard.press('s')
    await page.keyboard.press('End')
    await place(49999).waitFor()
    await page.keyboard.press('Enter')
    await get('.range-in:focus').waitFor()
    await page.keyboard.press('Escape')
    assert.equal(await key.evaluate((e) => e === document.activeElement), true)
    await key.click()
    await button('all').click()
    assert.equal(await button('in').locator('b').textContent(), '49998')
    const count = loads.length
    await controls('full')
    await button('in').click()
    await controls('done')
    assert.deepEqual(await visit(), [50000, 'sample-1', 'sample-49999'])
    assert(loads.length <= count + 4, 'only the fan may ask for a small preview')
    assert(!/sample-|样片/.test(await page.evaluate(() => JSON.stringify(history.state))))
    if (mobile) {
      for (const [w, h] of [
        [320, 568],
        [375, 667],
        [568, 320],
        [390, 844],
      ]) {
        await page.setViewportSize({ width: w, height: h })
        await controls('all-' + w)
      }
    }
    await button('undo').click()
    await key.click()
    await button('all').click()
    await get('.sheet-date select').selectOption('2025-12-31')
    await key.waitFor()
    assert.deepEqual(await visit(), ['sample-1', 'sample-2'])
    await key.click()
    await button('all').click()
    if (mobile) {
      await page.setViewportSize({ width: 320, height: 568 })
      await controls('small')
      await page.setViewportSize({ width, height })
    }
    assert.equal(await button('in').locator('b').textContent(), '26')
    await button('in').click()
    assert.equal((await visit()).length, 28)
    await key.click()
    await button('all').click()
    assert.equal(await button('in').count(), 0)
    await button('back').click()
    assert.equal((await visit()).length, 28)
    await get('.pick-strip a').click()
    await get('.screening').waitFor()
    await page.goBack()
    await key.waitFor()
    assert.equal(await rank.textContent(), '28')
    assert.equal(await button('undo').count(), 0)
    await page.reload()
    await key.waitFor()
    assert.deepEqual(await visit(), [])
    // Keep four five-digit numbers visible together, including the two
    // choices on a half-selected range. Use the real virtualised grid.
    if (mobile) {
      await page.setViewportSize({ width: 320, height: 568 })
      await page.evaluate(async () => {
        const { tray } = await import('/src/selection.ts')
        tray.batch(
          Array.from({ length: 25000 }, (_, i) => 'sample-' + i * 2),
          'add',
        )
      })
      await get('.pick-fan').waitFor()
      await key.click()
      await get('.index-viewport').evaluate((el) => {
        el.scrollTop = el.scrollHeight * 0.33
      })
      await page.waitForFunction(() =>
        Array.from(document.querySelectorAll('.contact [data-place]')).some(
          (b) => Number(b.dataset.place) > 12000 && Number(b.dataset.place) < 24000,
        ),
      )
      const start = get('.contact [data-place]').first()
      await start.click()
      await start.press('End')
      await place(49999).press('Enter')
      await get('.range-bar[data-wide]').waitFor()
      for (const action of ['in', 'out']) assert((await button(action).locator('b').innerText()).length >= 5)
      await controls('both')
      await button('back').click()
      assert.deepEqual(await visit(), [25000, 'sample-0', 'sample-49998'])
    }
    assert.deepEqual(errors, [])
    console.log(
      engine,
      width,
      '50,000 prints, range direction, keyboard, shift, undo, catalogue filter, data saving and reload passed',
    )
  } catch (e) {
    await shoot('error')
    console.error({
      engine,
      width,
      err: errors,
      fragment: new URL(page.url()).hash,
      focus: await page.evaluate(() => document.activeElement?.className),
      range: await get('.pick-strip').allInnerTexts(),
    })
    throw e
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
            ...(process.env.LARGE_PRINT ? ['--blink-settings=minimumFontSize=18'] : []),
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
