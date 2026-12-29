// The little camera draws a postcard from the train's illustrated scenery.
// Only packaged demos and in-memory downloads, never a camera or a live site.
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
  cacheDir: 'node_modules/.vite-card-' + engine,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})

async function check(browser, width, height, quiet) {
  const phone = width < 950
  const portrait = height > width
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: phone,
    isMobile: phone && engine !== 'firefox',
    reducedMotion: quiet ? 'reduce' : 'no-preference',
  })
  const errors = []
  const unexpected = []
  const root = site.resolvedUrls.local[0]
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (r) => {
    const url = r.url()
    if (r.method() !== 'GET' || !(url.startsWith(root) || /^(data|blob):/.test(url)))
      unexpected.push([r.method(), r.resourceType()])
  })
  await page.addInitScript(() => {
    window.stains = []
    const draw = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (src, ...args) {
      if (
        this.canvas.closest('.postcard') &&
        !(src instanceof HTMLCanvasElement) &&
        !(src instanceof HTMLImageElement && src.src.includes('/railway/art/'))
      )
        window.stains.push(src.nodeName || typeof src)
      return draw.call(this, src, ...args)
    }
    if (navigator.mediaDevices)
      navigator.mediaDevices.getUserMedia = () => {
        window.stains.push('camera')
        return Promise.reject(new Error('camera'))
      }
  })
  const get = (q) => page.locator(q)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const dialog = get('.postcard[open]')
  const lens = get('.card-lens')
  const release = get('.post-shutter:enabled')
  const paper = get('.card-paper')
  const mark = get('.post-mark')
  const retry = button('重新取景')
  const checkFits = async () => {
    const bad = await dialog.evaluate((el) => {
      const wrong = []
      for (const n of el.querySelectorAll('button, input, .card-stage, a')) {
        const b = n.getBoundingClientRect()
        if (
          b.width < 1 ||
          b.height < 1 ||
          b.top < -1 ||
          b.left < -1 ||
          b.right > innerWidth + 1 ||
          b.bottom > innerHeight + 1 ||
          !n.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
        )
          wrong.push(n.className || n.textContent)
      }
      return wrong
    })
    assert.deepEqual(bad, [])
  }
  const checkFile = async (hasSeal, portrait) => {
    const next = page.waitForEvent('download')
    await button('保存明信片').click()
    const file = await next
    assert.match(file.suggestedFilename(), /\.png$/)
    const data = await readFile(await file.path())
    assert.equal(data.toString('ascii', 1, 4), 'PNG')
    const w = portrait ? 1536 : 2256,
      h = portrait ? 2352 : 1632
    assert.deepEqual([data.readUInt32BE(16), data.readUInt32BE(20)], [w, h])
    const difference = await get('.card-cue a').evaluate(async (link) => {
      // Compare the actual rendered sheet with the generated image at a
      // regular grid. Only the ink is allowed to change, even after a drag.
      const copy = new Image()
      copy.src = link.href
      await copy.decode()
      const frame = document.querySelector('.card-paper canvas')
      const mark = document.querySelector('.post-mark')
      const w = frame.width,
        h = frame.height
      const xy = [(parseFloat(mark.style.left) * w) / 100, (parseFloat(mark.style.top) * h) / 100]
      const tmp = document.createElement('canvas')
      tmp.width = w
      tmp.height = h
      const ink = tmp.getContext('2d')
      ink.drawImage(copy, 0, 0)
      const src = frame.getContext('2d').getImageData(0, 0, w, h).data
      const dst = ink.getImageData(0, 0, w, h).data
      let inner = 0,
        outer = 0
      for (let y = 0; y < h; y += 8)
        for (let x = 0; x < w; x += 8) {
          const i = (w * y + x) * 4
          if (
            Math.abs(dst[i] - src[i]) +
              Math.abs(dst[i + 1] - src[i + 1]) +
              Math.abs(dst[i + 2] - src[i + 2]) <
            12
          )
            continue
          if (Math.hypot(x - xy[0], y - xy[1]) < 160) inner++
          else outer++
        }
      tmp.width = 0
      return { inner, outer }
    })
    assert.equal(difference.outer, 0)
    assert.ok(hasSeal ? difference.inner > 650 : difference.inner === 0, JSON.stringify(difference))
    await file.delete()
  }

  try {
    page.setDefaultTimeout(14000)
    await page.goto(root + '#/dates/train')
    // A swipe must not swallow clicks in the postcard portal afterward.
    const first = await get('.train-jump select').inputValue()
    const box = await get('.train-window').boundingBox()
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width * 0.79, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.22, y, { steps: 8 })
    await page.mouse.up()
    await page.waitForFunction(
      (old) =>
        document.querySelector('.train-jump select')?.value !== old &&
        document.querySelector('.train-stack')?.getAttribute('aria-busy') === 'false',
      first,
    )
    await button('看窗外').click()
    if (quiet) {
      // A memory-limited browser may temporarily refuse another context.
      await page.evaluate(() => {
        const proto = HTMLCanvasElement.prototype
        const get = proto.getContext
        proto.getContext = function (...args) {
          if (this.closest('.card-lens')) {
            proto.getContext = get
            return null
          }
          return get.apply(this, args)
        }
      })
    }
    const station = await get('.train-jump select').inputValue()
    await button('拍明信片').click()
    if (quiet) {
      await retry.waitFor()
      await retry.click()
    }
    await release.waitFor()
    await checkFits()
    assert.equal(await dialog.locator('time').getAttribute('datetime'), station)
    assert.equal(await dialog.evaluate((el) => el.hasAttribute('data-portrait')), portrait)
    const b = await lens.boundingBox()
    await page.mouse.move(b.x + b.width * 0.72, b.y + b.height * 0.52)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width * 0.26, b.y + b.height * 0.57, { steps: 6 })
    await page.mouse.up()
    await page.waitForFunction(() => document.querySelector('.post-span input')?.valueAsNumber > 70)
    const pan = await get('.post-span input').inputValue()
    await dialog.locator('header button').focus()
    await page.keyboard.press('Shift+ArrowLeft')
    await page.waitForFunction(
      (v) => Math.abs(document.querySelector('.post-span input').valueAsNumber - v + 10) < 0.15,
      +pan,
    )
    await button(portrait ? '切横幅' : '切竖幅').click()
    await checkFits()
    await button(portrait ? '切竖幅' : '切横幅').click()
    await dialog.getByRole('button', { name: '夜色', exact: true }).click()
    await get('.postcard[data-evening] .card-lens').waitFor()
    const range = get('.post-span input')
    await range.focus()
    await page.keyboard.press('Home')
    assert.equal(await range.inputValue(), '0')
    if (phone) await release.tap()
    else await page.keyboard.press('r')
    await paper.waitFor()
    await paper.evaluate(async (el) =>
      Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)),
    )
    await checkFits()
    assert.equal(await get('.train-jump select').inputValue(), station)
    if (!phone) {
      await page.keyboard.press('ArrowLeft')
      await page.waitForFunction(
        () => Math.abs(parseFloat(document.querySelector('.post-mark').style.left) - 81.1) < 0.1,
      )
    }
    const r = await paper.boundingBox()
    await paper.click({ position: { x: r.width * 0.24, y: r.height * 0.27 } })
    assert.ok(await mark.evaluate((el) => Math.abs(parseFloat(el.style.left) - 24) < 1))
    await paper.focus()
    await page.keyboard.press('Shift+ArrowRight')
    await page.waitForFunction(
      () => Math.abs(parseFloat(document.querySelector('.post-mark').style.left) - 39) < 1,
    )
    if (!quiet) {
      await page.evaluate(() => {
        const proto = HTMLCanvasElement.prototype
        const encode = proto.toBlob
        proto.toBlob = function (fn) {
          proto.toBlob = encode
          fn(null)
        }
      })
      await button('保存明信片').click()
      await page.getByText('明信片未生成，请重试').waitFor()
      await checkFile(true, portrait)
    }
    await button('去邮戳').click()
    await mark.waitFor({ state: 'hidden' })
    assert.equal(await get('.card-cue a').count(), 0)
    if (!quiet) await checkFile(false, portrait)
    await button('盖邮戳').click()
    await mark.waitFor()
    await button('重拍').click()
    await release.waitFor()
    if (quiet) {
      await button(portrait ? '切横幅' : '切竖幅').click()
      await release.click()
      await paper.waitFor()
      await checkFile(true, !portrait)
    }
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await get('.train-camera-key:focus').waitFor()
    await page.goForward()
    await release.waitFor()
    await page.goBack()
    await dialog.waitFor({ state: 'detached' })
    assert.equal(await get('.train-jump select').inputValue(), station)
    await button('拍明信片').click()
    await dialog.waitFor()
    assert.deepEqual(await page.evaluate(() => window.stains), [])
    await page.reload()
    await button('看窗外').waitFor()
    assert.equal(await page.evaluate(() => !!history.state?.postcard), false)
    assert.equal(await dialog.count(), 0)
    assert.deepEqual(errors, [])
    assert.deepEqual(unexpected, [])
    console.log(engine, width, height, quiet ? '静止' : '动态', '取景、盖戳、导出与往返通过')
  } finally {
    await page.close()
  }
}

let browser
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
  for (const [w, h, quiet] of [
    [1440, 900, false],
    [390, 844, false],
    [320, 568, true],
    [568, 320, true],
  ])
    await check(browser, w, h, quiet)
} finally {
  await browser?.close()
  await site.close()
}
