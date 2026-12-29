// node tests/viewfinder.mjs [chromium|firefox|webkit] • local samples only.
// Set VIEWFINDER_SHOTS to a scratch directory for screenshots.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.argv[2] || 'chromium'
const type = { chromium, firefox, webkit }[engine]
assert(type, 'Choose chromium, firefox or webkit')
const fixture = `
const prints = seed.slice()
seed.splice(0, seed.length, ...Array.from({ length: 28 }, (_, n) => {
  const sample = n === 1 ? prints.find(p => p.id === 'p3') : prints[n % prints.length]
  return {
    ...sample, id: 'local-' + n, title: '取景练习 ' + (n + 1), cloud: true, published: true,
    originalSrc: location.origin + '/detail/' + n + '.webp', downloadAllowed: false,
    downloadSrc: location.origin + '/forbidden/' + n + '.webp',
  }
}))
defaults.covers = []
`
const cacheDir = await mkdtemp(join(tmpdir(), 'viewfinder-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'viewfinder-fixture',
      enforce: 'pre',
      transform(source, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return source + '\n' + fixture
      },
    },
  ],
})
const shots = process.env.VIEWFINDER_SHOTS
let browser
try {
  if (shots) await mkdir(shots, { recursive: true })
  await app.listen()
  const url = app.resolvedUrls.local[0]
  const executablePath =
    process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
  browser = await type.launch(type === chromium ? { executablePath } : {})
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ]) {
    const mobile = width < 500
    const multiTouch = mobile && type === chromium
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: mobile,
      isMobile: mobile && type !== firefox,
      deviceScaleFactor: multiTouch ? 2 : 1,
      reducedMotion: mobile ? 'reduce' : 'no-preference',
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(15000)
    const errors = [],
      requests = []
    const get = (s) => page.locator(s)
    const dialog = get('dialog.pv')
    const finder = dialog.getByRole('button', { name: '取景窗' })
    const paper = finder.locator('canvas')
    const key = (k) => page.keyboard.press(k)
    const touch = async (...frames) => {
      const cdp = await page.context().newCDPSession(page)
      for (const [i, points] of frames.entries()) {
        await cdp.send('Input.dispatchTouchEvent', {
          type: i ? 'touchMove' : 'touchStart',
          touchPoints: points.map((point, id) => ({ ...point, id })),
        })
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await cdp.detach()
    }
    const capture = async (name) => {
      if (shots)
        await page.screenshot({
          path: join(shots, name + '-' + page.viewportSize().width + '.png'),
          animations: 'disabled',
        })
    }
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (/same key/.test(m.text())) errors.push(m.text())
    })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
      window.samples = []
      const draw = CanvasRenderingContext2D.prototype.drawImage
      CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
        if (this.canvas.closest('.pv-viewfinder'))
          window.samples.push([
            image.closest('.pv-slide')?.dataset.slot,
            image.complete && image.naturalWidth > 0,
            document.querySelector('dialog.pv').dataset.printId,
          ])
        return draw.call(this, image, ...args)
      }
    })
    let fail = true
    await page.route('**/*', async (route) => {
      const path = route.request().url()
      if (!path.startsWith(url) || path.includes('/forbidden/')) {
        errors.push('Unexpected request')
        return route.abort()
      }
      if (route.request().resourceType() === 'image') requests.push(path)
      if (!path.includes('/detail/')) return route.continue()
      if (fail) return route.abort()
      const id = path.endsWith('/1.webp') ? 'p3' : 'h2'
      return route.fulfill({
        contentType: 'image/webp',
        body: await readFile('public/photos/' + id + '.webp'),
      })
    })
    // Compare the opening against the actual transform of the full image.
    const pose = async () => {
      const state = await page.evaluate(async () => {
        const rect = (el) => el.getBoundingClientRect()
        const frame = (selector) => document.querySelector(selector)
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const layer = frame('[data-slot="0"] > div')
        const corners = frame('.pv-reticle')
        await Promise.allSettled(
          [...layer.getAnimations(), ...corners.getAnimations()].map((a) => a.finished),
        )
        const map = rect(frame('.pv-viewfinder canvas'))
        const stage = rect(frame('.pv-stage'))
        const opening = rect(corners)
        const image = frame('[data-slot="0"] > div img.pv-loaded')
        const { a: k, e: x, f: y } = new DOMMatrix(getComputedStyle(layer).transform)
        const fit = Math.min(stage.width / image.naturalWidth, stage.height / image.naturalHeight) * k
        const w = image.naturalWidth * fit,
          h = image.naturalHeight * fit
        const box = rect(frame('.pv-viewfinder'))
        const targets = ['.pv-bar', '.pv-next', '.pv-reel', '.pv-retry', '.pv-loading']
        return {
          actual: [
            (opening.x + opening.width / 2 - map.x) / map.width,
            (opening.y + opening.height / 2 - map.y) / map.height,
            opening.width / map.width,
            opening.height / map.height,
          ],
          expected: [0.5 - x / w, 0.5 - y / h, Math.min(1, stage.width / w), Math.min(1, stage.height / h)],
          clear: targets.every((s) => {
            if (!frame(s)) return true
            const t = rect(frame(s))
            return box.right <= t.left || box.left >= t.right || box.bottom <= t.top || box.top >= t.bottom
          }),
          k,
          x,
        }
      })
      assert(state.clear, 'Viewfinder covers a control')
      state.actual.forEach((x, i) => assert(Math.abs(x - state.expected[i]) < 0.007, JSON.stringify(state)))
      return state
    }
    // A pan queues a frame and then a React update. Under load even two
    // frames can pass before WebKit starts the new CSS transitions. Wait
    // for a different target on the full image before measuring both layers.
    const pan = async (gesture) => {
      const before = await get('[data-slot="0"] > div').evaluate((layer) => layer.style.transform)
      await gesture()
      await page.waitForFunction((last) => {
        const layer = document.querySelector('[data-slot="0"] > div')
        return layer && layer.style.transform !== last
      }, before)
      return pose()
    }
    const press = (x, y) => (mobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
    const pressAt = async (x, y) => {
      const box = await paper.boundingBox()
      await press(box.x + box.width * x, box.y + box.height * y)
    }
    await page.goto(url + '#/find')
    await get('.contact button[data-place="0"]').click()
    await get('[data-slot="0"] .pv-loaded').waitFor()
    await get('.pv-film button').first().waitFor()
    assert.equal(await dialog.getAttribute('data-print-id'), 'local-0')
    assert.equal(await get('.pv-viewfinder').count(), 0)
    const depth = await page.evaluate(() => history.length)
    assert.equal(requests.filter((r) => r.includes('/detail/')).length, 0)
    await key('+')
    await get('.pv-retry').waitFor()
    await finder.waitFor()
    assert(Math.abs((await pose()).k - 1.6) < 0.001)
    await capture('failed-detail')
    fail = false
    await get('.pv-retry').click()
    await get('[data-slot="0"] img[src*="/detail/"].pv-loaded').waitFor()
    assert.equal(requests.filter((r) => r.includes('/detail/')).length, 2)
    const initial = requests.length
    const [x, y, w, h] = (await pan(() => pressAt(0.98, 0.04))).actual
    assert(Math.abs(x - 1 + w / 2) < 0.02 && Math.abs(y - h / 2) < 0.02)
    await capture('edge')
    const rect = await get('.pv-reticle').boundingBox()
    const a = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    const b = { x: a.x - 176, y: a.y + 150 }
    const drag = async () => {
      if (multiTouch) return touch([a], [b])
      await page.mouse.move(a.x, a.y)
      await page.mouse.down()
      await page.mouse.move(b.x, b.y, { steps: 5 })
      await page.mouse.up()
    }
    const left = (await pan(drag)).actual
    assert(Math.abs(left[0] - w / 2) < 0.02 && Math.abs(left[1] - 1 + h / 2) < 0.02)
    await finder.focus()
    const right = await pan(() => key('ArrowRight'))
    assert(right.actual[0] > left[0] + 0.05)
    const centered = await pan(() => key('Enter'))
    assert(
      centered.actual.slice(0, 2).every((n) => Math.abs(n - 0.5) < 0.01),
      JSON.stringify(centered),
    )
    for (let n = 0; n < 5; n++) await key('+')
    await get('button.pv-reset').filter({ hasText: '8×' }).waitFor()
    const before = await pan(() => pressAt(0.65, 0.57))
    assert.equal(before.k, 8)
    assert.equal(requests.length, initial, 'A pan or repeated zoom fetched an extra print')
    assert.deepEqual(await page.evaluate(() => window.samples), [['0', true, 'local-0']])
    await capture('close')
    if (mobile) {
      const rotate = async (width, height) => {
        const opening = await get('.pv-reticle').evaluate((el) => el.style.height)
        await page.setViewportSize({ width, height })
        // The stage resizes a frame before the observer applies the new fit.
        await page.waitForFunction(
          (old) => document.querySelector('.pv-reticle').style.height !== old,
          opening,
        )
        const after = await pose()
        assert(before.actual.slice(0, 2).every((n, i) => Math.abs(n - after.actual[i]) < 0.02))
      }
      await rotate(height, width)
      await capture('rotated')
      await rotate(width, height)
    }
    await press(width / 2, height / 2)
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.pv-controls')).opacity === '0')
    assert.equal(await finder.evaluate((el) => getComputedStyle(el).pointerEvents), 'none')
    await press(width / 2, height / 2)
    await get('dialog[data-show="true"]').waitFor()
    assert.equal((await pose()).k, 8)
    assert.deepEqual(await page.evaluate(() => window.samples), [['0', true, 'local-0']])
    await finder.focus()
    await key('i')
    await get('.pv-info').waitFor()
    assert.equal(await finder.count(), 0)
    await key('Escape')
    await finder.waitFor()
    await finder.focus()
    await key('g')
    await get('.pv-dial input').waitFor()
    assert.equal(await finder.count(), 0)
    await key('Escape')
    await finder.waitFor()
    await key('s')
    await get('.pv-mark').waitFor()
    assert.equal(await finder.count(), 0)
    await get('.pv-mark').waitFor({ state: 'detached' })
    await finder.waitFor()
    await finder.focus()
    await key('Escape')
    await get('.pv-reset').waitFor({ state: 'detached' })
    assert.equal(await finder.count(), 0)
    if (multiTouch) {
      const fingers = (distance, shift) =>
        [-1, 1].map((sign) => ({ x: width / 2 + shift + distance * sign, y: height / 2 }))
      await touch(fingers(48, 0), fingers(96, 0), fingers(96, -26))
    } else if (mobile) {
      await press(width / 2, height / 2)
      await press(width / 2, height / 2)
    } else {
      await page.mouse.move(width / 2, height / 2)
      await page.mouse.wheel(0, -50)
      await get('.pv-stage[data-zoomed="true"]').waitFor()
      assert.equal(await finder.count(), 0)
      await page.mouse.wheel(0, -50)
    }
    await finder.waitFor()
    const gesture = await pose()
    assert(gesture.k > 1.2 && (!multiTouch || gesture.actual[0] > 0.51))
    if (multiTouch) {
      // While zoomed, a wide pinch can land on one or both arrows. Keep
      // the point between the fingers still, including an off-centre pinch.
      const arrows = await get('.pv-prev, .pv-next').evaluateAll((buttons) =>
        buttons.map((el) => {
          const r = el.getBoundingClientRect()
          const x = r.left + r.width / 2,
            y = r.top + r.height / 2
          if (!el.contains(document.elementFromPoint(x, y))) throw Error('Expected an exposed arrow')
          return { x, y }
        }),
      )
      const [prev, next] = arrows
      const squeeze = async (a, b, factor) => {
        const axis = (a.x + b.x) / 2
        const at = (n) => [a, b].map(({ x, y }) => ({ x: axis + (x - axis) * n, y }))
        const before = await pose()
        await touch(at(1), at((1 + factor) / 2), at(factor))
        await get('.pv-stage[data-dragging="false"]').waitFor()
        assert.equal(await dialog.getAttribute('data-print-id'), 'local-0')
        const after = await pose()
        assert(Math.abs(after.k - before.k * factor) < 0.01, JSON.stringify({ a, b, before, after }))
        assert(Math.abs(after.x - before.x * factor - (axis - width / 2) * (1 - factor)) < 1)
      }
      await squeeze(prev, next, 0.75)
      await squeeze(prev, { x: width * 0.7, y: prev.y }, 1.2)
      await squeeze({ x: width * 0.3, y: next.y }, next, 1.2)
    }
    await key('0')
    await get('.pv-viewfinder').waitFor({ state: 'detached' })
    await key('ArrowRight')
    await get('dialog[data-print-id="local-1"] [data-slot="0"] .pv-loaded').waitFor()
    await key('+')
    await finder.waitFor()
    await pose()
    await capture('portrait')
    const portrait = (await pan(() => pressAt(0.96, 0.05))).actual
    if (!mobile) assert(Math.abs(portrait[0] - 0.5) < 0.01, 'Portrait must not pan off its only movable axis')
    assert.deepEqual(await page.evaluate(() => window.samples.at(-1)), ['0', true, 'local-1'])
    if (mobile) {
      for (const [arrow, frame] of [
        ['prev', 0],
        ['next', 1],
      ]) {
        await get('.pv-' + arrow).tap()
        await get('dialog[data-print-id="local-' + frame + '"] [data-slot="0"] .pv-loaded')
          .first()
          .waitFor()
        await key('+')
        await finder.waitFor()
      }
    }
    assert.equal(await page.evaluate(() => history.length), depth)
    await finder.focus()
    await page.goBack()
    await dialog.waitFor({ state: 'detached' })
    assert.equal(new URL(page.url()).hash, '#/find')
    assert.deepEqual(errors, [])
    await page.close()
    console.log('Viewfinder passed in ' + engine + ' at ' + width + 'px')
  }
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
