// node tests/letter.mjs [chromium|webkit|firefox] — local demonstration content only.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.argv[2] || process.env.PLANE_BROWSER || 'chromium'
const type = { chromium, webkit, firefox }[engine]
assert(type, 'Choose chromium, webkit or firefox')
const cacheDir = await mkdtemp(join(tmpdir(), 'letter-'))
const server = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'error',
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'stationery',
      enforce: 'pre',
      transform(source, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts'))
          return (
            source +
            `
if (location.search === '?short') defaults.letter = '明天见。'
if (location.search === '?long') defaults.letter = defaults.letter.repeat(20) + '信末。'
`
          )
      },
    },
  ],
})

let browser
const errors = []
try {
  await server.listen()
  const local = server.resolvedUrls.local[0]
  const executablePath =
    type === chromium
      ? process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
      : type === webkit
        ? process.env.WEBKIT_PATH
        : undefined
  browser = await type.launch({ executablePath })
  for (const [width, height, fixture] of [
    [390, 844, '?long'],
    [1440, 900, ''],
    [568, 320, '?short'],
  ]) {
    const phone = width < 1000
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      isMobile: phone && type !== firefox,
      reducedMotion: 'no-preference',
      locale: 'zh-CN',
    })
    page.setDefaultTimeout(15000)
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/*', (route) => {
      if (route.request().url().startsWith(local)) return route.continue()
      errors.push('Unexpected remote request')
      return route.abort()
    })
    const get = (s) => page.locator(s)
    const wait = (state) => get('.future.' + state).waitFor()
    const active = (s) => get(s + ':focus').waitFor()
    const open = async () => {
      await get('.envelope').focus()
      await page.keyboard.press('Enter')
      await wait('open')
      await active('.letter')
    }
    const sealed = async () => {
      await wait('sealed')
      await active('.envelope')
      assert(
        await get('.envelope').evaluate((el) => {
          const rect = el.getBoundingClientRect()
          return (
            !el.inert &&
            scrollY === 0 &&
            rect.top > 0 &&
            rect.bottom < innerHeight &&
            rect.left > 0 &&
            rect.right < innerWidth
          )
        }),
      )
    }
    await page.goto(local + fixture + '#/future')
    await wait('sealed')
    await page.evaluate(() => document.fonts.ready)
    if (fixture === '?long') {
      await get('.envelope').click()
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.flap')).transform !== 'none')
      await page.keyboard.press('Escape')
      await sealed()
    }

    // Sample both sides of the hand-off while the real decoders and animations run.
    await page.evaluate(() => {
      window.exposures = []
      const pocket = document.querySelector('.slip')
      const leaf = document.querySelector('.letter')
      function inspect() {
        const root = document.querySelector('.future')
        if (root.matches('.opening,.closing')) {
          const seen = (el) =>
            getComputedStyle(el).visibility === 'visible' && +getComputedStyle(el).opacity > 0
          const a = pocket.getBoundingClientRect(),
            b = leaf.getBoundingClientRect()
          window.exposures.push({
            pocket: seen(pocket),
            leaf: seen(leaf),
            opening: root.matches('.opening'),
            delta: Math.max(...['top', 'left', 'width', 'height'].map((k) => Math.abs(a[k] - b[k]))),
          })
        }
        window.probe = requestAnimationFrame(inspect)
      }
      inspect()
    })
    await open()
    const text = await get('.letter-ink p').innerText()
    if (fixture === '?long') assert(text.endsWith('信末。'))
    if (fixture === '?short') assert.equal(text, '明天见。')
    assert.equal(await page.evaluate(() => history.state.reading), true)
    await page.emulateMedia({ media: 'print' })
    assert(await get('.letter-ink p').isVisible())
    assert.equal(
      await page
        .locator(
          'header:visible, footer:visible, .evening:visible, .fold-mark:visible, .letter-tools:visible',
        )
        .count(),
      0,
    )
    await page.emulateMedia({ media: 'screen' })
    assert.equal(
      await get('.mail-center').evaluate((el) => getComputedStyle(el).opacity),
      '1',
      'printing must not replay the entrance when the envelope returns',
    )
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
    if (fixture === '?long') assert(await page.evaluate(() => scrollY > 10 * innerHeight))
    // Never move the reader to the greeting before folding the last paragraph.
    const preserved = await page.evaluate(async () => {
      const y = scrollY
      document.querySelector('.letter-end button').click()
      await new Promise(requestAnimationFrame)
      return scrollY === y
    })
    assert(preserved)
    await sealed()
    const samples = await page.evaluate(() => {
      cancelAnimationFrame(window.probe)
      return window.exposures
    })
    assert(
      samples.every((s) => s.pocket !== s.leaf),
      'one and only one sheet must be exposed',
    )
    for (const opening of [true, false]) {
      const sequence = samples.filter((s) => s.opening === opening)
      assert(sequence.some((s) => s.leaf) && sequence.some((s) => s.pocket), 'both phases should play')
      const closest = Math.min(...sequence.map((s) => s.delta))
      console.log(
        engine,
        width,
        opening ? 'open' : 'close',
        sequence.length,
        'frames, nearest edges',
        closest.toFixed(1),
      )
    }

    if (fixture === '?long') {
      await open()
      await page.evaluate(() => scrollTo(0, innerHeight * 2))
      await page.waitForFunction(() => history.state.y === scrollY)
      await page.reload()
      await wait('open')
      await page.waitForFunction(() => scrollY === innerHeight * 2)
      await page.evaluate(() => (location.hash = '#/growth'))
      await get('.ar-book').first().waitFor()
      await page.goBack()
      await wait('open')
      await page.waitForFunction(() => scrollY === innerHeight * 2)
      await page.setViewportSize({ width: 844, height: 390 })
      await page.keyboard.press('Escape')
      await sealed()
      await get('.envelope').click()
      await wait('opening')
      await page.setViewportSize({ width, height })
      await wait('open')
      await get('.letter-tools button:last-child').click()
      await sealed()
      // Swiping as the flap turns should send the reader directly to
      // the requested passage, without a fixed envelope over the footer.
      await get('.envelope').click()
      await wait('opening')
      await page.evaluate(() => scrollTo(0, innerHeight))
      await wait('open')
      assert.equal(await page.evaluate(() => scrollY), height)
      await page.keyboard.press('Escape')
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await sealed()
    }
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open()
    assert.equal(await get('.letter-ink p').innerText(), text)
    await page.keyboard.press('Escape')
    await sealed()
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
}
