// One day has 600 prints in the middle of a larger archive. A selection
// can start on the wall, in the viewer or at the star in the masthead.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const cacheDir = await mkdtemp(join(tmpdir(), 'day-pick-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'day-prints',
      enforce: 'pre',
      transform(code, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts'))
          return (
            code +
            `
const samples = seed.splice(0,seed.length)
for (let i=0;i<1770;i++) {
  seed.push({...samples[i%samples.length],id:'proof-'+i,title:'风车课 '+(i+1),
  category:i%2?'kids':'teacher', date:i<600?'2026-05-16':i<1200?'2026-05-28':'2026-04-01'})
}
for(let i=0;i<11;i++)
  seed.push({...samples.find(p=>p.id===(i===10?'p1':'p5')),id:'brief-'+i,title:'海边 '+(i+1), date:'2026-06-07'})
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
    isMobile: mobile && engine !== 'firefox',
    hasTouch: mobile,
    reducedMotion: mobile ? 'reduce' : 'no-preference',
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

  const get = (selector) => page.locator(selector)
  const day = '#/dates/2026-05-16'
  const title = '风车课 348'
  const pick = get('.contact button[aria-current="true"]')
  const strip = get('.projection-link')
  const earlier = get('.day-ruler input')
  const source = get('.day-scope button').nth(2)
  const resume = page.getByRole('link', { name: '继续选片' })
  const shoot = async (step) => {
    if (process.env.CHECK_ART)
      await page.screenshot({
        path: join(process.env.CHECK_ART, 'day-' + engine + '-' + width + '-' + step + '.jpg'),
        quality: 93,
      })
  }
  async function assertPlace(starred, expected = title) {
    await get('.pick-key[aria-pressed="true"]').waitFor()
    await pick.waitFor()
    assert.equal(await get('.sheet-date select').inputValue(), '2026-05-16')
    assert.equal(await get('.finder-scope button').nth(2).getAttribute('aria-pressed'), 'true')
    assert.equal(await pick.getAttribute('aria-pressed'), String(starred))
    assert.equal(await pick.getAttribute('title'), expected)
    if (expected === title) assert.equal(await pick.getAttribute('data-place'), '173')
    assert(
      await pick.evaluate((el) => {
        const { top, bottom } = el.closest('.index-viewport').getBoundingClientRect()
        const r = el.getBoundingClientRect()
        return r.top < bottom && r.bottom > top
      }),
    )
    assert.equal(new URL(page.url()).hash, '#/find/pick')
    assert(!/风车课|proof-|2026-05-16/.test(await page.evaluate(() => JSON.stringify(history.state))))
  }
  async function goDay() {
    await earlier.waitFor()
    assert.equal(await earlier.inputValue(), '173')
    assert.equal(await source.getAttribute('aria-pressed'), 'true')
  }
  try {
    await page.goto(root + day)
    await source.click()
    await get('.day-ruler input[max="299"]').waitFor()
    await earlier.fill('173')
    await get('.day-row [data-number="173"]').waitFor()
    await shoot('filtered')
    await get('.day-row [data-number="173"]').click()
    await get('.pv-star').click()
    await get('.pv-visit').click()
    await resume.click()
    await assertPlace(true)
    await shoot('resume')
    await page.goBack()
    await resume.waitFor()
    await page.goBack()
    await goDay()
    await get('.day-density').click()
    await get('.day-density[aria-pressed=true]').waitFor()
    await earlier.fill('173')
    await goDay()
    await shoot('dense')
    if (mobile) {
      const sizes = [
        [844, 390],
        [568, 320],
        [480, 320],
        [320, 568],
        [width, height],
      ]
      for (const [w, h] of sizes) {
        await page.setViewportSize({ width: w, height: h })
        await page.waitForFunction(() => {
          const el = document.querySelector('.day-row [data-number="173"]')
          if (!el) return false
          const r = el.getBoundingClientRect()
          const box = document.querySelector('.day-tools').getBoundingClientRect()
          return r.top < innerHeight && r.bottom > box.bottom && box.top >= 0
        })
        const box = await get('.day-tools').evaluate((el) => ({
          height: el.offsetHeight,
          inside: [...el.querySelectorAll('button,a,input')].every((child) => {
            const r = child.getBoundingClientRect()
            return (
              r.left >= 0 &&
              r.right <= innerWidth &&
              child.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
            )
          }),
        }))
        await shoot('turn-' + w)
        assert(box.inside, 'all controls visible at ' + w)
        assert(box.height < (w > h ? 54 : 96), 'tools fit at ' + w)
        await goDay()
      }
    }
    await get('.day-pick').click()
    await assertPlace(true)
    assert(await get('.contact.dense').isVisible())
    await get('.contact [data-place="174"]').click()
    await get('.projection-link span:text-is("2")').waitFor()
    await page.goBack()
    await goDay()
    await strip.click()
    await resume.click()
    await assertPlace(true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await get('.contact [data-place="0"]').waitFor()
    assert.equal(await get('.sheet-date select').inputValue(), '')
    assert.equal(await strip.count(), 0)
    if (mobile) {
      // Short rolls use the layout anchor without a film ruler.
      await page.goto(root + '#/dates/2026-06-07')
      await get('.day-pick').waitFor()
      await page.waitForFunction(
        () => document.documentElement.scrollHeight > innerHeight && history.state?.dayVisit,
      )
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
      await page.waitForFunction(() => {
        const r = document.querySelector('[data-number="10"]')?.getBoundingClientRect()
        return (
          r &&
          r.top < innerHeight &&
          r.bottom > 0 &&
          scrollY + innerHeight >= document.documentElement.scrollHeight - 2
        )
      })
      await shoot('short-roll')
      await get('.day-pick').click()
      const last = get('.contact [aria-current] img')
      await last.waitFor()
      await shoot('short-edit')
      assert.equal(await last.getAttribute('data-print-source'), 'brief-10')
      const box = await last.boundingBox(),
        viewport = await get('.index-viewport').boundingBox()
      assert(box.y + box.height <= viewport.y + viewport.height + 1 && box.y >= viewport.y - 1)
    }
    assert.deepEqual(errors, [])
    console.log(engine, width, '当天筛选、放映室、直接选片、密度、返回与刷新通过')
  } catch (e) {
    console.error({
      width,
      errors,
      href: page.url(),
      ruler: (await earlier.count()) ? await earlier.inputValue() : null,
    })
    await shoot('error')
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
