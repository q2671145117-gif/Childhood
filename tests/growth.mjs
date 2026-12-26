// node tests/growth.mjs [--screenshots] · Local demo photos and a synthetic long journal only.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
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
  date: new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),
  cloud: true, published: i !== 472, subjects: [subject],
})))
defaults.covers=seed.slice(0,5).map(p=>p.id)
`
const app = await createServer({
  mode: 'test',
  cacheDir: 'node_modules/.vite-growth',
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
    await shot('roll')
    await link.click()
    await page.waitForURL('**/#/dates/2025-01-01')
    await get('.ar-contact').waitFor()
    await page.goBack()
    await link.waitFor()
    assert.equal(await get('.ar-chapters [aria-pressed="true"]').innerText(), '2025')
    assert.deepEqual(errors, [])
    await page.close()
    console.log('Growth reel and diary passed at ' + width + 'px')
  }
} finally {
  await browser?.close()
  await app.close()
}
