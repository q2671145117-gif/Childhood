// Six original tickets. All drawing and saving must work in an offline tab after opening the press.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const app = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'silent',
  cacheDir: 'node_modules/.vite-press-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})
let browser
try {
  await app.listen()
  const root = app.resolvedUrls.local[0]
  browser = await { chromium, firefox, webkit }[engine].launch(
    engine === 'chromium'
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  for (const phone of [true, false]) {
    const size = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }
    const p = await browser.newPage({
      viewport: size,
      hasTouch: phone,
      isMobile: phone && engine !== 'firefox',
      locale: 'zh-CN',
      acceptDownloads: true,
      reducedMotion: phone ? 'reduce' : 'no-preference',
    })
    p.setDefaultTimeout(15000)
    const errors = [],
      drawings = [],
      requests = []
    p.on('pageerror', (err) => errors.push(err.message))
    const g = (sel) => p.locator(sel)
    const key = (button) => p.keyboard.press(button)
    const enter = g('.atlas-press')
    const slip = g('.ink-slip')
    const save = g('.ink-take .press-action')
    const state = async (i, bits) => {
      await g('[data-print="' + i + '"][data-mask="' + bits + '"]').waitFor()
      assert.equal(
        await g('.ink-box [aria-pressed=true]').count(),
        bits.toString(2).replaceAll('0', '').length,
      )
    }
    const focus = (sel) => p.waitForFunction((s) => document.activeElement?.matches(s), sel)
    const pdf = async () => {
      if (engine !== 'chromium') return
      const doc = await p.pdf({ format: 'A4', preferCSSPageSize: true })
      assert.equal(doc.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length, 1)
      assert(doc.length > 32000)
      assert.equal(
        doc.toString('latin1').match(/\/URI\s*\(/g)?.length,
        7,
        'tickets are working exhibition links',
      )
    }
    const layout = async () => {
      const issues = await g('dialog[open]').evaluate((d) => {
        const problems = []
        if (d.scrollHeight > d.clientHeight + 2 || d.scrollWidth > d.clientWidth + 2)
          problems.push('overflow')
        for (const el of d.querySelectorAll('button, .ink-six canvas')) {
          const r = el.getBoundingClientRect()
          if (
            !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) ||
            r.left < -1 ||
            r.top < -1 ||
            r.bottom > innerHeight + 1 ||
            r.right > innerWidth + 1
          )
            problems.push(el.className + ' ' + el.textContent.slice(0, 10))
        }
        return problems
      })
      assert.deepEqual(issues, [])
    }
    await p.route('**/*', (route) => {
      const url = route.request().url()
      if (/^(data:|blob:)/.test(url)) return route.continue()
      if (!url.startsWith(root) || url.includes('/photos/')) {
        errors.push('unexpected network request')
        return route.abort()
      }
      if (url.includes('/press/') && !url.includes('entry.css')) drawings.push(url)
      requests.push(url)
      return route.continue()
    })
    await p.goto(root + '#/map')
    await g('.atlas-sea[data-painted]').waitFor()
    assert.equal(drawings.length, 0, 'no workshop artwork on the map')
    await enter.click()
    await state(2, 0)
    await focus('.ink-slip')
    await g('.atlas[data-still]').waitFor()
    assert(drawings.length > 0)
    await p.evaluate(() => document.fonts.ready.then(() => true))
    const network = requests.length
    if (!phone) await p.waitForTimeout(950)
    await layout()
    await key('Space')
    await state(2, 1)
    assert.equal(await slip.evaluate((b) => b.getAnimations({ subtree: true }).length > 0), !phone)
    await key('4')
    await key('3')
    await state(2, 13)
    await key('1')
    await state(2, 12)
    await g('.ink-box button').first().click()
    await slip.click()
    await state(2, 15)
    await slip.click()
    await state(2, 15)
    await key('End')
    await state(5, 0)
    await key('ArrowRight')
    await state(0, 0)
    await key('ArrowLeft')
    await key('Home')
    await state(0, 0)
    await g('.press-pager button').last().click()
    await state(1, 0)
    const box = await slip.boundingBox(),
      x = box.x + box.width * 0.72,
      y = box.y + box.height * 0.53
    if (phone && engine === 'chromium') {
      const session = await p.context().newCDPSession(p)
      const touch = (type, dx) =>
        session.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: dx === undefined ? [] : [{ x: x - dx, y, id: 0 }],
        })
      await touch('touchStart', 0)
      for (const dx of [15, 25, 38, 56, 74, 90]) await touch('touchMove', dx)
      await touch('touchEnd')
      await session.detach()
    } else {
      await p.mouse.move(x, y)
      await p.mouse.down()
      await p.mouse.move(x - 97, y, { steps: 6 })
      await p.mouse.up()
    }
    await state(2, 15)
    await key('ArrowRight')
    await state(3, 0)
    if (phone) await slip.tap()
    else await slip.click()
    await state(3, 1)
    await key('ArrowLeft')
    await state(2, 15)
    await slip.locator('[data-print]').dispatchEvent('contextlost')
    await g('.ink-again').waitFor()
    await slip.click()
    await g('.ink-again').waitFor({ state: 'detached' })
    await state(2, 15)

    // An export cancelled by navigation must never download the next visitor's ticket.
    await p.evaluate(() => {
      const canvas = HTMLCanvasElement.prototype
      const previous = canvas.toBlob
      canvas.toBlob = function (cb) {
        window.finish = () => {
          canvas.toBlob = previous
          cb(new Blob(['cancelled']))
        }
      }
      window.clicked = 0
      document.addEventListener(
        'click',
        (e) => {
          if (e.target.matches('a[download]')) window.clicked++
        },
        true,
      )
      window.revoked = []
      const revoke = URL.revokeObjectURL.bind(URL)
      URL.revokeObjectURL = (url) => {
        window.revoked.push(url)
        revoke(url)
      }
    })
    await save.click()
    await p.waitForFunction(() => !!window.finish)
    await key('ArrowLeft')
    await state(1, 0)
    await p.evaluate(() => window.finish())
    assert.equal(await p.evaluate(() => window.clicked), 0)
    if (!phone) await key('ArrowRight')
    await p.evaluate(() => {
      const canvas = HTMLCanvasElement.prototype
      const previous = canvas.toBlob
      canvas.toBlob = function (cb) {
        canvas.toBlob = previous
        cb(null)
      }
    })
    await save.click()
    await save.filter({ hasText: '重试' }).waitFor()
    const [file] = await Promise.all([p.waitForEvent('download'), save.click()])
    const png = await readFile(await file.path())
    assert.equal(png.toString('ascii', 1, 4), 'PNG')
    assert.equal(png.readUInt32BE(16), 1792)
    assert.equal(png.readUInt32BE(20), 2752)
    assert.equal(file.suggestedFilename().includes('涂色'), phone)
    const href = await g('.ink-take a').getAttribute('href')
    assert(href.startsWith('blob:'))
    await file.delete()
    if (phone) await key('ArrowRight')
    await state(2, 15)
    await g('.press-edition').click()
    const done = () => g('.ink-check .press-action:enabled').filter({ hasText: '打印' }).waitFor()
    await done()
    await focus('.press-back')
    await p.waitForFunction((url) => window.revoked.includes(url), href)
    await p.waitForTimeout(phone ? 25 : 730)
    await layout()
    const plates = () =>
      g('.ink-six canvas').evaluateAll((rows) =>
        rows.map((c) => {
          const ctx = c.getContext('2d')
          const data = ctx.getImageData(0, 0, c.width, c.height).data
          let color = 0,
            ink = 0
          for (let i = 0; i < data.length; i += 4 * 19) {
            if (data[i + 3] === 255 && data[i + 1] < 100) ink++
            if (Math.abs(data[i] - data[i + 2]) > 40) color++
          }
          return { color, ink }
        }),
      )
    const color = await plates()
    assert.equal(new Set(color.map((i) => i.ink)).size, 6)
    assert(color.every((c) => c.ink > 75 && c.color > 100))
    if (!phone) await pdf()
    await g('.ink-toggle button').last().click()
    await done()
    assert((await plates()).every((t) => t.ink > 50 && !t.color))
    if (phone) await pdf()
    await g('.ink-six canvas').first().dispatchEvent('contextlost')
    await g('.ink-check button').filter({ hasText: '重新排版' }).click()
    await done()
    await p.evaluate(() => {
      window.print = () => (window.printed = true)
    })
    await g('.ink-check .press-action').click()
    assert.equal(await p.evaluate(() => window.printed), true)
    assert.equal(requests.length, network)
    await p.goBack()
    await state(2, 15)
    await focus('.press-edition')
    await p.goForward()
    await done()
    await key('Escape')
    await state(2, 15)
    await key('Escape')
    await g('.island-press').waitFor({ state: 'detached' })
    await focus('.atlas-press')
    await enter.click()
    await state(2, 15)
    await g('.press-edition').click()
    await done()
    await p.reload()
    await g('.atlas-sea[data-painted]').waitFor()
    assert.equal(await g('.island-press').count(), 0)
    await enter.click()
    await state(2, 0)
    assert.deepEqual(errors, [])
    await p.close()
    console.log('Local tickets, ink plates, swipe, restart, A4, PNG and history passed', engine, size.width)
  }
} finally {
  await browser?.close()
  await app.close()
}
