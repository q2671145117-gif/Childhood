// Isolated, metered library. A loupe may use only the current exposure.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.argv[2] || process.env.PLANE_BROWSER || 'chromium'
const type = { chromium, firefox, webkit }[engine]
assert(type)
const cacheDir = await mkdtemp(join(tmpdir(), 'optics-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'loupe-fixture',
      enforce: 'pre',
      transform(source, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts'))
          return (
            source +
            `
const copies = ['h2','p3','h1'].map(id=>seed.find(p=>p.id===id))
seed.splice(0,seed.length,...copies.map((p,n)=>({
 ...p, cloud:true,published:true,downloadAllowed:false,
 originalSrc:location.origin+'/not-needed/'+n+'.webp',
 downloadSrc:location.origin+'/private/'+n+'.webp'
})))
defaults.covers=[]
`
          )
      },
    },
  ],
})
let browser
try {
  await app.listen()
  const url = app.resolvedUrls.local[0]
  browser = await type.launch(
    type === chromium
      ? {
          executablePath:
            process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
        }
      : {},
  )
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
    [320, 568],
  ]) {
    const phone = width < 700
    const p = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: phone ? 2 : 1,
      isMobile: phone && type !== firefox,
      hasTouch: phone,
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
      serviceWorkers: 'block',
    })
    const images = [],
      errors = []
    const get = (s) => p.locator(s)
    const lens = get('.optics-body[data-ready]')
    const active = get('dialog.pv[open]')
    const key = (k) => p.keyboard.press(k)
    p.setDefaultTimeout(10000)
    p.on('pageerror', (e) => errors.push(e.message))
    await p.route('**/*', (r) => {
      const path = r.request().url()
      if (!path.startsWith(url) || /\/(not-needed|private)\//.test(new URL(path).pathname)) {
        errors.push('unexpected resource')
        return r.abort()
      }
      if (r.request().resourceType() === 'image') images.push(path)
      return r.continue()
    })
    await p.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
      window.exposures = []
      const draw = CanvasRenderingContext2D.prototype.drawImage
      CanvasRenderingContext2D.prototype.drawImage = function (img, ...args) {
        if (this.canvas.closest('.optics')) {
          window.exposures.push([
            img.closest('.pv-slide')?.dataset.slot,
            !!img.naturalWidth,
            img.classList.contains('pv-loaded'),
            ...args,
          ])
        }
        return draw.call(this, img, ...args)
      }
    })
    await p.goto(url + '#/find')
    await get('.contact button[data-place="0"]').click()
    await get('[data-slot="0"] img.pv-loaded').waitFor()
    await p.waitForLoadState('networkidle')
    const id = await active.getAttribute('data-print-id')
    assert.equal(id, 'h2')
    const initial = images.length
    const start = { x: width * 0.48, y: height / 2 }
    const end = { x: width * 0.7, y: height / 2 + 10 }
    const sample = () => p.evaluate(() => window.exposures.at(-1))
    const waitDrawn = () => p.waitForFunction(() => window.exposures.length > 0)
    const press = async () => {
      await p.mouse.move(start.x, start.y)
      await p.mouse.down()
      await lens.waitFor()
    }
    await press()
    await waitDrawn()
    const before = await sample()
    assert.deepEqual(before.slice(0, 3), ['0', true, true])
    assert.equal(await get('.pv-controls').evaluate((el) => el.inert), true)
    if (width === 320)
      assert.equal(await get('.optics-ring').evaluate((el) => getComputedStyle(el).animationName), 'none')
    await p.mouse.move(end.x, end.y, { steps: 8 })
    await p.waitForFunction((x) => window.exposures.at(-1)[3] < x, before[3])
    const canvas = await get('.optics-glass canvas').elementHandle()
    await p.mouse.up()
    await lens.waitFor({ state: 'detached' })
    assert.equal(await canvas.evaluate((el) => el.width), 0)
    assert.equal(await active.getAttribute('data-print-id'), id)
    await key('l')
    await lens.waitFor()
    const dial = get('.optics-dial input')
    const original = await sample()
    await key('ArrowRight')
    await p.waitForFunction((x) => window.exposures.at(-1)[3] !== x, original[3])
    assert.equal(await active.getAttribute('data-print-id'), id)
    await key('=')
    assert.equal(await dial.inputValue(), '3.5')
    await dial.focus()
    await key('Home')
    assert.equal(await dial.inputValue(), '1.5')
    await key('End')
    assert.equal(await dial.inputValue(), '5')
    await get('.optics-dial button').first().click()
    assert.equal(await dial.inputValue(), '4.5')
    await key('Escape')
    await lens.waitFor({ state: 'detached' })
    await key('i')
    await get('.optics-open').click()
    await lens.waitFor()
    if (phone) {
      const r = await lens.boundingBox()
      const ratio = await get('[data-slot="0"] img.pv-loaded').evaluate(
        (i) => i.naturalHeight / i.naturalWidth,
      )
      assert(r.y + r.height < (height - width * ratio) / 2, 'glass covers landscape photo')
    }
    await get('.optics-close').click()
    await lens.waitFor({ state: 'detached' })
    assert.equal(images.length, initial, 'magnifying the print must not download any more images')
    if (type === chromium && width === 390) {
      const cdp = await p.context().newCDPSession(p)
      const touch = (type, ...points) =>
        cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: points.map(({ x, y }, id) => ({ x, y, id })),
        })
      await touch('touchStart', start)
      await lens.waitFor()
      await touch('touchMove', end)
      await touch('touchEnd')
      await lens.waitFor({ state: 'detached' })
      await touch('touchStart', start)
      await lens.waitFor()
      await touch('touchStart', start, end)
      await lens.waitFor({ state: 'detached' })
      await touch('touchEnd')
      await cdp.detach()
      assert.equal(images.length, initial)
    }
    // Simulate the one-frame WebKit hit-test gap when closing the dial.
    // The press reaches the dialog. All moves reach the photograph again.
    const bare = type === chromium && !phone
    const stage = get('.pv-stage')
    if (bare) await stage.evaluate((el) => (el.style.pointerEvents = 'none'))
    await p.mouse.move(width * 0.76, height / 2)
    if (bare)
      assert(
        await p.evaluate(() =>
          document.elementFromPoint(innerWidth * 0.76, innerHeight / 2)?.matches('dialog.pv'),
        ),
      )
    await p.mouse.down()
    if (bare) await stage.evaluate((el) => (el.style.pointerEvents = ''))
    await p.mouse.move(width * 0.27, height / 2, { steps: 6 })
    await p.mouse.up()
    await get('dialog[data-print-id="p3"] [data-slot="0"] img.pv-loaded').waitFor()
    assert.equal(await lens.count(), 0)
    await key('l')
    await lens.waitFor()
    const initialPos = await sample()
    await key('Shift+ArrowLeft')
    await p.waitForFunction((left) => window.exposures.at(-1)[3] > left, initialPos[3])
    const centre = async () =>
      p.evaluate(async () => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const [, , , left, top, w, h] = window.exposures.at(-1)
        const side = document.querySelector('.optics-glass canvas').width
        return [(side / 2 - left) / w, (side / 2 - top) / h]
      })
    const startPoint = await centre()
    const frames = await p.evaluate(() => window.exposures.length)
    await p.setViewportSize({ width: height, height: width })
    await p.waitForFunction((n) => window.exposures.length > n, frames)
    const point = await centre()
    assert(
      point.every((value, i) => Math.abs(value - startPoint[i]) < 0.001),
      'pinned inspection followed a different spot on rotation',
    )
    for (let i = 0; i < 5; i++) await key('Shift+ArrowDown')
    await centre()
    const ring = await lens.boundingBox(),
      dock = await get('.optics-controls').boundingBox()
    assert(ring.y + ring.height < dock.y, 'the dial covers the glass at the lower edge')
    await key('Escape')
    await lens.waitFor({ state: 'detached' })
    await key('l')
    await lens.waitFor()
    await p.goBack()
    await active.waitFor({ state: 'detached' })
    assert.equal(await lens.count(), 0)
    assert.deepEqual(errors, [])
    await p.close()
    console.log(engine, width, 'hold, drag, scale, handoff, rotate and release passed')
  }
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
