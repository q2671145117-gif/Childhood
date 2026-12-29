// The interactive colour wheel must never ship a photograph inside a wallpaper.
// Only bundled, fictitious exhibition data is visible in these browser contexts.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const site = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'error',
  cacheDir: 'node_modules/.vite-prism-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
let browser
const failures = []
try {
  await site.listen()
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  const root = site.resolvedUrls.local[0]
  for (const phone of [false, true]) {
    const width = phone ? 390 : 1440,
      height = phone ? 844 : 900
    const p = await browser.newPage({
      viewport: { width, height },
      hasTouch: phone,
      isMobile: phone && engine !== 'firefox',
      acceptDownloads: true,
      reducedMotion: phone ? 'reduce' : 'no-preference',
    })
    p.setDefaultTimeout(18000)
    p.on('pageerror', (e) => failures.push(e.message))
    const photos = []
    await p.route('**/*', (r) => {
      const url = r.request().url()
      if (url.startsWith('blob:') || url.startsWith('data:')) return r.continue()
      if (!url.startsWith(root)) {
        failures.push('unexpected remote request')
        return r.abort()
      }
      if (url.includes('/photos/')) photos.push(url)
      return r.continue()
    })
    let release
    const held = new Promise((r) => {
      release = r
    })
    await p.route('**/prism/Prism.tsx*', async (r) => {
      await held
      return r.continue()
    })
    await p.goto(root + '#/kids/colors')
    const lens = p.locator('.prism-lens')
    const enter = p.locator('.prism-open')
    const opened = p.locator('.prism[open]')
    const dial = p.locator('.prism-rail')
    const dye = p.locator('.prism-dyes')
    const save = p.locator('.prism-tools button').last()
    const angle = () => lens.evaluate((el) => el.style.getPropertyValue('--turn'))
    const moved = (previous) =>
      p.waitForFunction(
        (a) => document.querySelector('.prism-lens').style.getPropertyValue('--turn') !== a,
        previous,
      )
    const idle = async () => {
      const pos = await angle()
      await p.waitForTimeout(200)
      assert.equal(await angle(), pos)
    }
    const layout = async () => {
      const rendered = await opened.evaluate((el) => {
        const bounds = el.getBoundingClientRect()
        const visible = [...el.querySelectorAll('button')].every((e) => {
          const r = e.getBoundingClientRect()
          return r.bottom <= bounds.bottom + 1 && r.right <= bounds.right + 1 && r.left >= -1 && r.top >= -1
        })
        const c = el.querySelector('canvas')
        const pixel = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data
        return {
          visible,
          lit: pixel[0] > 70,
          overflow: el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1,
        }
      })
      assert.deepEqual(rendered, { visible: true, lit: true, overflow: false })
    }
    await enter.waitFor()
    assert.equal(
      await p.evaluate(() =>
        performance.getEntriesByType('resource').some((e) => e.name.includes('prism/Prism.tsx')),
      ),
      false,
    )
    await enter.focus()
    await enter.click()
    await p.locator('.prism-open[aria-busy=true]').waitFor()
    if (phone) await p.locator('.toggle').click()
    else await p.locator('.paintbox button').nth(2).click()
    const colour = await p.locator('.pigment-pool small').innerText()
    release()
    if (phone) {
      await p.locator('.prism-open[aria-busy=false]').waitFor({ state: 'attached' })
      assert.equal(await opened.count(), 0, 'a deferred dialog must not open above the menu')
      await p.keyboard.press('Escape')
      await p.locator('.top.expanded').waitFor({ state: 'detached' })
      await p.waitForFunction(() => getComputedStyle(document.body).overflowY !== 'hidden')
      await enter.click()
    }
    await opened.waitFor()
    assert.equal(await dye.locator('small').innerText(), colour)
    await lens.waitFor()
    assert(await lens.evaluate((el) => el === document.activeElement))
    if (phone) await idle()
    else {
      await moved(await angle())
      await dial.locator('[aria-label="暂停转动"]').click()
      await idle()
    }
    await layout()
    const count = photos.length
    const before = await angle()
    await p.keyboard.press('ArrowLeft')
    await moved(before)
    const { x, y, width: diam } = await lens.boundingBox()
    const click = await angle()
    await p.mouse.move(x + diam * 0.37, y + diam * 0.23)
    await p.mouse.down()
    await p.mouse.move(x + diam * 0.71, y + diam * 0.28, { steps: 6 })
    await p.mouse.up()
    await moved(click)
    await dye.locator('button').nth(1).click()
    await dye.locator('button[aria-pressed=true]').nth(0).waitFor()
    assert.equal(await dye.locator('button').nth(1).getAttribute('aria-pressed'), 'true')
    for (const shape of ['星芒', '雪晶']) {
      await dial.getByRole('button', { name: shape }).click()
      assert.equal(await dial.locator('button[aria-pressed=true]').innerText(), shape)
    }
    const [file] = await Promise.all([p.waitForEvent('download'), save.click()])
    assert.equal(file.suggestedFilename(), '小小的镜头-万花筒.png')
    const bytes = await readFile(await file.path())
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(bytes.readUInt32BE(16), Math.round(2560 * Math.min(1, width / height)))
    assert.equal(bytes.readUInt32BE(20), Math.round(2560 * Math.min(1, height / width)))
    for (let i = 8; i + 12 <= bytes.length; i += 12 + bytes.readUInt32BE(i)) {
      assert(!['eXIf', 'tEXt', 'zTXt', 'iTXt'].includes(bytes.toString('ascii', i + 4, i + 8)))
    }
    await p.locator('.prism-saved a').waitFor()
    await idle()
    await dial.getByRole('button', { name: '花瓣' }).click()
    await p.locator('.prism-saved').waitFor({ state: 'detached' })
    await p.setViewportSize(phone ? { width: 568, height: 320 } : { width: 980, height: 700 })
    await p.waitForTimeout(350)
    await layout()
    assert.equal(photos.length, count, 'turning, resizing and saving use only local pigments')
    await p.goBack()
    await opened.waitFor({ state: 'detached' })
    assert(await enter.evaluate((e) => !document.body.style.overflow && document.activeElement === e))
    if (phone) {
      await p.locator('.toggle').click()
      await p.locator('.top.expanded').waitFor()
    }
    await p.goForward()
    await p.locator('.top.expanded').waitFor({ state: 'detached' })
    await opened.waitFor()
    await p.keyboard.press('Escape')
    await opened.waitFor({ state: 'detached' })
    assert.equal(await p.evaluate(() => !!history.state?.prism), false)
    assert(
      await p.evaluate(
        () => getComputedStyle(document.body).overflowY !== 'hidden' && !document.querySelector('main').inert,
      ),
      'forward and back releases mobile navigation and scroll',
    )
    await p.close()
    console.log(engine, width, 'kaleidoscope, motion, gestures, history, rotation & local PNG passed')
  }
  assert.deepEqual(failures, [])
} finally {
  await browser?.close()
  await site.close()
}
