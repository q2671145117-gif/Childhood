// node tests/rails.mjs [chromium|firefox|webkit] — bundled demo photos only.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.argv[2] || 'chromium'
const type = { chromium, firefox, webkit }[engine]
assert(type, 'Choose chromium, firefox or webkit')
// Enough rolls to display the normally hidden group and viewer controls.
// Small packaged previews keep the test about the drag, independent of decoding.
const fixture = `
const originals = seed.slice()
seed.length = 0
for(let i=0;i<96;i++){
  const p=originals[i%originals.length]
  seed.push({...p,id:'rail-'+i,title:'样片 '+i,child:'',caption:'',published:true,
    category:i<48?'teacher':'kids',src:p.thumb,date:i<32?'2025-04-14':p.date})
}
defaults.covers=seed.slice(0,5).map(p=>p.id)
`
const cacheDir = await mkdtemp(join(tmpdir(), 'rails-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
  plugins: [
    {
      name: 'gallery-rails',
      enforce: 'pre',
      transform(source, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return source + '\n' + fixture
      },
    },
  ],
})

async function run(browser, mobile) {
  const base = app.resolvedUrls.local[0]
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: 'reduce',
  })
  const errors = []
  const touch = mobile && (await page.context().newCDPSession(page))
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => {
    if (route.request().url().startsWith(base)) return route.continue()
    errors.push('Unexpected remote request')
    return route.abort()
  })
  const visit = (route) => page.goto(base + '#/' + route, { waitUntil: 'domcontentloaded' })
  // Use the browser's own range control. Setting value or dispatching a
  // synthetic input event would miss WebKit losing movement after a press.
  async function drag(selector, active, end = 0.74) {
    const slider = page.locator(selector)
    await slider.waitFor()
    await slider.scrollIntoViewIfNeeded()
    await page.evaluate(() => document.fonts.ready)
    const before = await page.evaluate((s) => {
      const e = s && document.querySelector(s)
      return e ? e.getAttribute('aria-label') || e.textContent : scrollY
    }, active)
    const box = await slider.boundingBox()
    const start = end < 0.5 ? 0.9 : 0.06
    const point = (t) => ({ x: box.x + box.width * (start + t * (end - start)), y: box.y + box.height / 2 })
    const send = (type, touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints })
    if (touch) {
      await send('touchStart', [point(0)])
      for (let i = 1; i <= 7; i++) await send('touchMove', [point(i / 7)])
    } else {
      await page.mouse.move(point(0).x, point(0).y)
      await page.mouse.down()
      await page.mouse.move(point(1).x, point(1).y, { steps: 7 })
    }
    const [value, min, max] = await slider.evaluate((e) => [e.valueAsNumber, +e.min, +e.max])
    assert(
      Math.abs((value - min) / (max - min) - Math.min(1, end)) < 0.14,
      selector + ' should follow the pointer',
    )
    if (active) {
      const frame = page.locator(active)
      assert.equal((await frame.getAttribute('aria-label')) || (await frame.textContent()), before)
    } else assert.equal(await page.evaluate(() => scrollY), before)
    if (touch) await send('touchEnd', [])
    else await page.mouse.up()
    await page.waitForFunction(
      ([s, previous]) => {
        if (!s) return scrollY !== previous
        const e = document.querySelector(s)
        return e && (e.getAttribute('aria-label') || e.textContent) !== previous
      },
      [active, before],
    )
    assert.equal(Number(await slider.inputValue()), value)
  }
  try {
    await visit('teacher')
    const hall = '.hung-print[aria-current]'
    await drag('.frame-steps input', hall)
    await page.locator(hall).click()
    await page.locator('.pv-heading strong').waitFor()
    await drag('.pv-seek input', '.pv-heading strong', 0.24)
    await page.goBack()
    await page.locator('dialog.pv').waitFor({ state: 'detached' })
    await visit('kids')
    await page.locator('.line-print[aria-current]').waitFor()
    await drag('.frame-steps input', '.line-print[aria-current]', 1.03)
    await visit('teacher/single')
    await drag('.reel .ticks input', '.reel-foot h2')
    await visit('teacher/spreads')
    await drag('.spread-seek input', '.spread-caption strong')
    await visit('dates/2025-04-14')
    await drag('.day-ruler input', null)
    assert.deepEqual(errors, [])
    console.log('Native gallery, viewer and shooting day controls passed', engine, mobile ? 'touch' : 'mouse')
  } catch (e) {
    console.error({ engine, mobile, route: new URL(page.url()).hash, errors })
    throw e
  } finally {
    await page.close()
  }
}
let browser
try {
  await app.listen()
  browser = await type.launch({
    executablePath:
      engine === 'chromium'
        ? process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
        : type.executablePath(),
  })
  await run(browser, false)
  if (engine === 'chromium') await run(browser, true)
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
