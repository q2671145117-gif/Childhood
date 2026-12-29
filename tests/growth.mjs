// node tests/growth.mjs [--screenshots] · Local demo photos and a synthetic long journal only.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const fixture = `
const samples = seed.slice()
const subject = {
  id: 'journal', name: '小树', published: true, letter: '愿你在每个清晨都有新的发现。',
  entries: [{date: '2024-12-20', text: '今天种下了一颗种子。'.repeat(50)}],
}
seed.splice(0, seed.length, ...Array.from({length:473}, (_,i) => ({
  ...samples[i % samples.length], id: 'print-' + i, title: '第' + (i+1) + '天',
  ...(i === 2 ? {src: '/photos/h1.webp?delayed-reel'} : {}),
  ...(location.search === '?scrub' ? {
    src: '/reel/'+i+'/display.webp', thumb: '/reel/'+i+'/thumb.webp', metadata: undefined,
  } : {}),
  date: new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),
  cloud: true, published: i !== 472, subjects: [subject],
  ...(i === 0 ? { photographer:subject, creator:subject } : {}),
})))
defaults.covers=seed.slice(0,5).map(p=>p.id)
`
const cacheDir = await mkdtemp(join(tmpdir(), 'growth-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'sample-growth-journal',
      enforce: 'pre',
      transform(source, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return source + '\n' + fixture
      },
    },
  ],
})

// Give every print distinct URLs, even when the source photograph repeats.
// Crossing years on the scale must not fetch the intervening photographs.
async function scrub(page, url, phone) {
  const body = await readFile(new URL('../public/photos/h1-t.webp', import.meta.url))
  const requests = []
  await page.route('**/reel/*/*.webp', (route) => {
    const [, , id, file] = new URL(route.request().url()).pathname.split('/')
    requests.push(id + '/' + file)
    return route.fulfill({
      body,
      contentType: 'image/webp',
      headers: { 'Cache-Control': 'private, no-store' },
    })
  })
  await page.addInitScript((saveData) => {
    Object.defineProperty(navigator, 'connection', { value: { saveData, effectiveType: '4g', downlink: 5 } })
  }, phone)
  await page.goto(url + '?scrub#/growth/journal')
  await page.locator('.reel-launch').click()
  await page.locator('.reel-note.is-current').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const rail = page.locator('.reel-timeline input')
  const directory = page.locator('.reel-directory')
  const toggle = page.locator('.reel-toggle')
  const counter = page.locator('.reel-controls > span')
  const session = phone && (await page.context().newCDPSession(page))
  const touch = (type, point) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] })
  async function hold(from, to) {
    const box = await rail.boundingBox()
    const point = (n) => ({ x: box.x + box.width * n, y: box.y + box.height / 2 })
    if (phone) {
      await touch('touchStart', point(from))
      for (let i = 1; i <= 24; i++) await touch('touchMove', point(from + ((to - from) * i) / 24))
    } else {
      await page.mouse.move(point(from).x, point(from).y)
      await page.mouse.down()
      await page.mouse.move(point(to).x, point(to).y, { steps: 24 })
    }
    const value = Number(await rail.inputValue())
    assert(Math.abs(value / Number(await rail.getAttribute('max')) - to) < 0.1, 'Thumb follows the pointer')
    assert.equal(parseInt(await counter.innerText()), value + 1)
    assert.equal(requests.length, 0, 'Requests before release: ' + requests.length)
    return value
  }
  const release = () => (phone ? touch('touchEnd') : page.mouse.up())
  const ready = () =>
    page.locator('.growth-reel img').evaluateAll((images) => Promise.all(images.map((img) => img.decode())))
  const frame = (i) => page.locator('.reel-photo[aria-label$="第' + i + '天"]')
  // The first print may already be open in the book or prefetched by the player.
  await ready()
  requests.length = 0
  const pageNumber = await hold(0.03, 0.78)
  assert.equal(await toggle.getAttribute('aria-label'), '继续放映')
  const date = new Date(Date.UTC(2025, 0, pageNumber)).toISOString().slice(0, 10)
  assert.equal(await rail.getAttribute('aria-valuetext'), date + '，第' + (pageNumber + 1) + '页')
  assert.equal(await page.locator('.reel-timeline output').innerText(), date.replaceAll('-', ' . '))
  assert.equal(await page.locator('.reel-note.is-current').count(), 1)
  await release()
  await frame(pageNumber).waitFor()
  await ready()
  assert.deepEqual(requests.sort(), [pageNumber - 1 + '/display.webp', pageNumber - 1 + '/thumb.webp'])
  assert.equal(await toggle.getAttribute('aria-label'), '继续放映')
  requests.length = 0
  await toggle.click()
  await ready()
  assert.deepEqual(requests.sort(), phone ? [] : [pageNumber + '/display.webp', pageNumber + '/thumb.webp'])
  requests.length = 0
  await hold(0.78, 0.15)
  if (phone) await touch('touchCancel')
  else {
    await page.keyboard.press('Escape')
    const box = await rail.boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await release()
  }
  assert.equal(await rail.inputValue(), String(pageNumber))
  assert.equal(await page.locator('.reel-timeline output').count(), 0)
  assert.deepEqual(requests, [])
  await rail.focus()
  await hold(0.78, 0.51)
  await directory.focus()
  await release()
  assert.equal(await rail.inputValue(), String(pageNumber))
  assert.deepEqual(requests, [])
  await rail.press('ArrowRight')
  await frame(pageNumber + 1).waitFor()
  assert(await rail.evaluate((el) => el === document.activeElement))
  await directory.click()
  await ready()
  requests.length = 0
  const first = page.locator('.reel-sheet button').first()
  const prior = await first.getAttribute('aria-label')
  const sheet = await hold(0.84, 0.16)
  assert.equal(await rail.getAttribute('aria-valuetext'), '第' + (sheet + 1) + '组')
  assert.equal(await first.getAttribute('aria-label'), prior)
  await release()
  await ready()
  assert.equal(await rail.inputValue(), String(sheet))
  assert.deepEqual(
    requests.sort(),
    Array.from({ length: 12 }, (_, n) => sheet * 12 + n - 1 + '/thumb.webp').sort(),
  )
  await page.keyboard.press('Escape')
  assert(await directory.evaluate((el) => el === document.activeElement))
  assert.equal(await rail.inputValue(), String(pageNumber + 1))
}

let browser
try {
  await app.listen()
  const url = app.resolvedUrls.local[0]
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const phone = width < 600
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: phone,
      hasTouch: phone,
      reducedMotion: phone ? 'reduce' : 'no-preference',
    })
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('**/*', (route) =>
      route.request().url().startsWith(url) ? route.continue() : route.abort(),
    )
    const get = (s) => page.locator(s).first()
    const shot = async (name) => {
      if (!process.argv.includes('--screenshots')) return
      await page.waitForTimeout(1100)
      await page.screenshot({ path: '/tmp/growth-' + width + '-' + name + '.png' })
    }
    const fits = async () => {
      await page.evaluate(() => document.fonts.ready)
      assert(
        await get('.reel-sheet').evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth + 2 &&
            Array.from(el.querySelectorAll('.reel-caption')).every(
              (c) => c.scrollWidth <= c.clientWidth + 1,
            ) &&
            el.getBoundingClientRect().bottom <= innerHeight,
        ),
        'Contact sheet fits in view',
      )
    }
    await page.goto(url + '#/growth/journal')
    const folio = get('.book-controls input')
    await folio.waitFor()
    await page.waitForFunction(
      () =>
        document.querySelector('.book-controls input')?.getAttribute('aria-valuetext') === '第1页，共474页',
    )
    await page.locator('.book-controls .frame-steps button').last().click()
    const credit = get('.flat-leaf:has(a[href="#/dates/2025-01-01"]) .leaf-sign')
    await credit.waitFor()
    assert.equal(await credit.getAttribute('aria-label'), '小树拍摄、创作、出镜')
    const spread = phone ? '2' : '2至3'
    assert.equal(await folio.getAttribute('aria-valuetext'), '第' + spread + '页，共474页')
    if (phone) {
      await page.setViewportSize({ width: 568, height: 320 })
      await page.locator('.open-pair').waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.waitForFunction(
        () =>
          document.querySelector('.book-controls input')?.getAttribute('aria-valuetext') ===
          '第2至3页，共474页',
      )
      for (const record of await page.locator('.flat-leaf .leaf-record').all()) {
        assert(
          await record.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          'credit fits a short landscape folio',
        )
      }
      await page.setViewportSize({ width, height })
      await page.locator('.one-page').waitFor()
    }
    await page.locator('.book-controls .frame-steps button').first().click()
    await get('.flat-leaf .hand-note').waitFor()
    await get('.reel-launch').click()
    const index = get('.reel-directory')
    const timeline = get('.reel-timeline input')
    await get('.reel-note.is-current').waitFor()
    assert.equal(await timeline.getAttribute('max'), '473')
    assert.equal(await get('.reel-toggle').getAttribute('aria-label'), phone ? '继续放映' : '暂停放映')
    await index.click()
    assert.equal(await timeline.getAttribute('max'), '39')
    assert.equal(await page.locator('.reel-sheet button').count(), 12)
    assert.equal(await page.locator('.reel-sheet img').count(), 11)
    assert.match(await get('.reel-sheet [aria-current]').innerText(), /种子/)
    await fits()
    await shot('proofs')
    if (phone) {
      assert.equal(await get('.growth-reel').evaluate((el) => el.getAnimations({ subtree: true }).length), 0)
      await page.setViewportSize({ width: 568, height: 320 })
      await fits()
      await shot('landscape')
      await page.setViewportSize({ width: 320, height: 568 })
      await fits()
      await page.setViewportSize({ width, height })
    }
    await page.keyboard.press('End')
    assert.equal(await timeline.inputValue(), '39')
    assert.equal(await page.locator('.reel-sheet button').count(), 6)
    assert.equal((await page.locator('.reel-frame').count()) <= 2, true)
    await get('.reel-sheet .reel-hand').click()
    await get('.reel-note.is-current').waitFor()
    assert.equal(await timeline.inputValue(), '473')
    assert.match(await get('.reel-note.is-current').innerText(), /新的发现/)
    await index.click()
    await get('.reel-playback [aria-label="上一组"]').click()
    assert.equal(await timeline.inputValue(), '38')
    await page.keyboard.press('Escape')
    assert.equal(await timeline.inputValue(), '473')
    await index.click()
    await get('.reel-sheet button').click()
    await get('.reel-photo').waitFor()
    assert.equal(await timeline.inputValue(), '468')
    assert.equal(await get('.reel-toggle').getAttribute('aria-label'), '继续放映')
    await get('.reel-photo').click()
    await get('dialog.pv').waitFor()
    await page.goBack()
    await get('dialog.pv').waitFor({ state: 'detached' })
    assert.equal(await timeline.inputValue(), '468')
    await get('.reel-close').click()
    await get('.growth-reel').waitFor({ state: 'detached' })
    await get('.book-year select').selectOption('2025')
    const slow = Promise.withResolvers()
    await page.route(/h1\.webp\?delayed-reel$/, async (route) => {
      await slow.promise
      await route.continue()
    })
    await get('.reel-launch').click()
    await get('.reel-photo').waitFor()
    assert.equal(await timeline.getAttribute('max'), '364')
    assert.equal(await get('.reel-frame.is-current .leaf-sign').textContent(), '小树拍摄、创作、出镜')
    await page.keyboard.press('ArrowRight')
    await get('.reel-photo[aria-label$="第2天"]').waitFor()
    await page.keyboard.press('ArrowRight')
    await get('.reel-changing').waitFor()
    assert.equal(await page.locator('.reel-photo').count(), 0)
    assert(await get('.reel-frame.is-current').evaluate((frame) => frame.inert))
    slow.resolve()
    await get('.reel-photo[aria-label$="第3天"]').click()
    await get('dialog.pv').waitFor()
    await page.goBack()
    await get('dialog.pv').waitFor({ state: 'detached' })
    assert.equal(await timeline.inputValue(), '2')
    await get('.reel-close').click()
    await get('.growth-reel').waitFor({ state: 'detached' })
    await page.getByRole('link', { name: '长卷', exact: true }).click()
    const link = get('.ar-shoot-day')
    assert.equal(await link.getAttribute('href'), '#/dates/2025-01-01')
    assert.equal(await get('.ar-pages .leaf-sign').textContent(), '小树拍摄、创作、出镜')
    await shot('roll')
    await link.click()
    await page.waitForURL('**/#/dates/2025-01-01')
    await get('.ar-contact').waitFor()
    await page.goBack()
    await link.waitFor()
    assert.equal(await get('.ar-chapters [aria-pressed="true"]').innerText(), '2025')
    await scrub(page, url, phone)
    assert.deepEqual(errors, [])
    await page.close()
    console.log('Growth reel and diary passed at ' + width + 'px')
  }
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { force: true, recursive: true })
}
