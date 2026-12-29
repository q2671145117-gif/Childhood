// node tests/selected-viewer.mjs [chromium|webkit]. The projector and the fan
// both open a selection, even if it happens to match a regular gallery.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.argv[2] || 'chromium'
const cacheDir = await mkdtemp(join(tmpdir(), 'picked-prints-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'selection-samples',
      enforce: 'pre',
      transform(code, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts'))
          return (
            code +
            `
const samples = seed.splice(0,seed.length)
for(let i=0;i<140;i++) {
  seed.push({...samples[i%samples.length],id:'proof-'+i,title:'样片 '+i})
}
defaults.covers = []
`
          )
      },
    },
  ],
})

async function check(browser, width, height) {
  const mobile = width < 800
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: 'no-preference',
    serviceWorkers: 'block',
  })
  const root = app.resolvedUrls.local[0]
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error' && /same key|unique.*key|Maximum update depth|TypeError/i.test(e.text()))
      errors.push(e.text())
  })
  page.setDefaultTimeout(16000)
  await page.route('**/*', (route) => {
    if (route.request().url().startsWith(root)) return route.continue()
    errors.push('Unexpected remote request')
    return route.abort()
  })
  const get = (s) => page.locator(s)
  const click = (s) => (mobile ? get(s).tap() : get(s).click())
  const key = (k) => page.keyboard.press(k)
  const sheet = get('.index-viewport')
  const top = () => sheet.evaluate((el) => el.scrollTop)
  const active = get('dialog.pv')
  const order = () => page.evaluate(() => window.picks.read())
  const tile = (id) => '.contact button:has(img[data-print-source="' + id + '"])'
  const current = async (id, index, count) => {
    await get('dialog.pv[open][data-print-id="' + id + '"]').waitFor()
    await page.waitForFunction(
      ({ index, count }) => {
        const number = document.querySelector('.pv-heading span')?.textContent
        return (
          number?.replace(/\s/g, '') ===
          String(index + 1).padStart(2, '0') + '/' + String(count).padStart(2, '0')
        )
      },
      { index, count },
    )
    assert.equal(await get('.pv-star').getAttribute('aria-pressed'), 'true')
  }
  const closed = async () => {
    await active.waitFor({ state: 'detached' })
    await page.waitForFunction(() => !history.state?.light && !document.documentElement.style.overflow)
  }
  const shown = (id) =>
    get('.projected-slide[data-visible=true] img[data-print-source="' + id + '"]').waitFor()
  try {
    await page.goto(root + '#/find')
    await get('.contact [data-place="0"]').waitFor()
    await page.evaluate(async () => {
      window.picks = (await import('/src/selection.ts')).tray
    })
    await get('.finder-input').fill('样片')
    await click('.pick-key')
    await get('.pick-strip').waitFor()
    await click('[aria-label="紧凑排列"]')
    await get('.contact.dense').waitFor()
    await sheet.evaluate((el) => (el.scrollTop = el.scrollHeight * 0.48))
    await page.waitForFunction(
      () => Number(document.querySelector('.contact [data-place]')?.dataset.place) > 20,
    )
    const ids = await sheet.evaluate((el) => {
      const box = el.getBoundingClientRect()
      return [...el.querySelectorAll('button[data-place] img')]
        .filter((img) => {
          const r = img.getBoundingClientRect()
          return r.top >= box.top && r.bottom <= box.bottom
        })
        .slice(0, 5)
        .map((img) => img.dataset.printSource)
    })
    assert.equal(ids.length, 5)
    const [a, b, c, d, e] = ids
    for (const id of ids) await click(tile(id))
    assert.deepEqual(await order(), ids)
    const bookmark = await top()
    const entries = await page.evaluate(() => history.length)
    await click('.pick-fan')
    await current(e, 4, 5)
    await key('Home')
    await key('ArrowRight')
    await current(b, 1, 5)
    await click('.pv-star')
    await current(c, 1, 4)
    assert.deepEqual(await order(), [a, c, d, e])
    await get('.pv-mark').waitFor()
    await click('.pv-prev')
    await current(a, 0, 4)
    await click('.pv-play')
    await current(c, 1, 4)
    assert.equal(await active.getAttribute('data-playing'), 'true')
    await key('s')
    await current(d, 1, 3)
    assert.equal(await active.getAttribute('data-playing'), 'true')
    assert.equal(await get('.pv-film button').count(), 3)
    await key('End')
    await current(e, 2, 3)
    await key('s')
    await current(d, 1, 2)
    assert.equal(await active.getAttribute('data-playing'), 'false')
    assert.equal(await page.evaluate(() => history.length), entries + 1)
    await page.goBack()
    await closed()
    assert.equal(await get('.pick-count b').innerText(), '2')
    assert.equal(await get('.finder-input').inputValue(), '样片')
    assert(Math.abs((await top()) - bookmark) < 2)
    assert.equal(await get(tile(d)).getAttribute('aria-pressed'), 'true')
    await get(tile(d) + '[aria-current]:focus').waitFor()
    // Editing after closing must not resurrect an obsolete ordering on Forward.
    await page.evaluate((id) => window.picks.move(id, 0), d)
    await page.goForward()
    await current(d, 0, 2)
    await page.evaluate((id) => window.picks.move(id, 0), a)
    await current(d, 1, 2)
    await click('.pv-play')
    await key('s')
    await current(a, 0, 1)
    assert.equal(await active.getAttribute('data-playing'), 'false')
    assert.equal(await get('.pv-play').count(), 0)
    await key('s')
    await closed()
    assert.deepEqual(await order(), [])
    assert(Math.abs((await top()) - bookmark) < 2)
    assert.equal(await get('.pick-fan').count(), 0)
    await page.goForward()
    assert.equal(await active.count(), 0)
    await page.goBack()
    await closed()

    // Before a distant jump has finished fading, the previous print can
    // become the next neighbour. It must not appear in two slots.
    for (const id of [a, b, c, d]) await click(tile(id))
    await click('.pick-fan')
    await current(d, 3, 4)
    await get('.pv-film button').nth(1).click()
    await key('s')
    await current(c, 1, 3)
    assert.equal(await get('.pv-slide').count(), 3)
    // A different search may have contributed a print outside this view.
    // Returning from it must not scroll this sheet to an unrelated row.
    await page.evaluate(() => window.picks.toggle('proof-0'))
    await key('End')
    await current('proof-0', 3, 4)
    await key('Escape')
    await closed()
    assert(Math.abs((await top()) - bookmark) < 2)
    assert.equal(await get(tile('proof-0')).count(), 0)
    await page.evaluate(() => window.picks.clear())

    // The projector restores the print still visible at close, by id.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const id of [a, b, c]) await click(tile(id))
    await click('.pick-strip a')
    await shown(a)
    await click('.screen-print')
    await current(a, 0, 3)
    await key('ArrowRight')
    await key('s')
    await current(c, 1, 2)
    await key('Escape')
    await closed()
    await shown(c)
    await click('.screen-print')
    await key('s')
    await current(a, 0, 1)
    await key('Escape')
    await closed()
    await shown(a)
    await click('.lamp-switch')
    await current(a, 0, 1)
    await click('.pv-star')
    await closed()
    await get('.screen-empty').waitFor()
    await click('.screen-empty a')
    await get('.pick-strip').waitFor()
    assert(Math.abs((await top()) - bookmark) < 2)
    assert.equal(await get('.finder-input').inputValue(), '样片')

    // Even a gallery identical to the tray stays on the unstarred print.
    await get('.finder-input').fill('样片')
    await page.evaluate(() => {
      for (let i = 0; i < 140; i++) window.picks.toggle('proof-' + i)
    })
    await click('.pick-key')
    await click(tile(a))
    await current(a, Number(a.slice(6)), 140)
    await key('s')
    assert.equal(await active.getAttribute('data-print-id'), a)
    assert.equal(await get('.pv-star').getAttribute('aria-pressed'), 'false')
    assert.match(await get('.pv-counter').getAttribute('aria-label'), /\/ 140$/)
    await key('Escape')
    await closed()
    await click('.pick-key')
    await click('.pick-fan')
    await current('proof-139', 138, 139)
    // Hold the last stop while the selected roll shrinks.
    const seek = await get('.pv-seek input').boundingBox()
    await page.mouse.move(seek.x + seek.width - 2, seek.y + seek.height / 2)
    await page.mouse.down()
    await get('.pv-seek output').waitFor()
    await page.evaluate(() => window.picks.toggle('proof-139'))
    await current('proof-138', 137, 138)
    await page.mouse.up()
    await current('proof-138', 137, 138)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await get('.contact button').first().waitFor()
    assert.equal(await active.count(), 0)
    assert.equal(await get('.projection-link span').count(), 0)
    assert.deepEqual(errors, [])
    console.log('Selected viewer, order, live removals, back and ordinary gallery passed', engine, width)
  } catch (error) {
    console.error({
      engine,
      width,
      errors,
      viewer: await active.getAttribute('data-print-id', { timeout: 300 }).catch(() => null),
      heading: await get('.pv-heading')
        .textContent({ timeout: 350 })
        .catch(() => null),
    })
    throw error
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
