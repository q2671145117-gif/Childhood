// Run with node tests/speed/gallery.mjs. Only local demo files are served.
// Distinct no-store URLs make even a short-lived, misplaced DOM window observable.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const count = 1200
const fixture = `
const sample = seed.find(p => p.id === 'h1')
seed.splice(0,seed.length,...Array.from({length:${count}},(_,n)=>{
  const base = location.origin + '/prints/' + n + '/'
  const src = base+'display.webp', thumb = base+'thumb.webp' + (location.search === '?map' ? '?map' : '')
  return {...sample,id:'frame-'+n,title:'样片 '+n,category:'kids',child:'',
    date:location.search === '?day' ? '2025-12-31' : new Date(Date.UTC(2025,11,31)-Math.floor(n/5)*86400000).toISOString().slice(0,10),
    src, thumb, cloud:true, published:true, originalSrc:base+'original.webp',
    metadata:{srcSet:thumb+' 480w, '+src+' 1672w'}}
}))
defaults.covers = []
`
const thumb = await readFile('public/photos/h1-t.webp')
const display = await readFile('public/photos/h1.webp')
const cacheDir = await mkdtemp(join(tmpdir(), 'gallery-test-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [
    {
      name: 'local-gallery-fixture',
      enforce: 'pre',
      transform(code, id) {
        if (id.split('?')[0].endsWith('/src/seed.ts')) return code + '\n' + fixture
      },
    },
  ],
})

// Cross the whole paper with a finger or the mouse, using the same no-store
// print URLs as the gallery. Only the final virtual window may be requested.
async function checkWallMap(page, mobile, requests) {
  const wall = page.locator('main .wall')
  const map = page.locator('main .wall-map')
  const sample = page.locator('main .wall-sample')
  const location = () =>
    wall.evaluate((el) => ({
      transform: el.querySelector('.wall-plane').style.transform,
      x: history.state.wallX,
      y: history.state.wallY,
      zoom: history.state.wallZoom,
    }))
  const ready = () =>
    wall.locator('img').evaluateAll(async (images) => {
      await Promise.all(images.map((img) => img.decode()))
      return images.map((img) => Number(img.dataset.printSource.slice(6)))
    })
  const session = mobile && (await page.context().newCDPSession(page))
  const touch = (type, point) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] })
  const down = async (point) => {
    if (mobile) return touch('touchStart', point)
    await page.mouse.move(point.x, point.y)
    await page.mouse.down()
  }
  const move = (p) => (mobile ? touch('touchMove', p) : page.mouse.move(p.x, p.y))
  const release = () => (mobile ? touch('touchEnd') : page.mouse.up())
  const box = await map.boundingBox()
  const point = (t) => ({ x: box.x + t * box.width, y: box.y + t * box.height })
  await map.press('Home')
  await wall.locator('[data-print-source="frame-0"]').waitFor()
  await ready()
  const start = await location()
  requests.length = 0
  await down(point(0.05))
  for (let i = 1; i <= 24; i++) await move(point(0.05 + (i * 0.9) / 24))
  await page.waitForFunction(() => {
    const map = document.querySelector('.wall-map').getBoundingClientRect()
    const frame = document.querySelector('.wall-map .wall-sight').getBoundingClientRect()
    return frame.right > map.right - 6 && frame.bottom > map.bottom - 6
  })
  assert.equal(await sample.locator('img').count(), 0)
  assert(parseInt(await sample.locator('b').innerText()) > count * 0.9)
  assert.match(await sample.locator('time').innerText(), /2025 \. 05/)
  assert.deepEqual(await location(), start)
  assert.deepEqual(requests, [])
  await release()
  await sample.waitFor({ state: 'detached' })
  const prints = await ready()
  const end = await location()
  assert(end.x > 35 && end.y > 26)
  assert(prints.length <= 30 && prints.every((i) => i > count * 0.8))
  assert.deepEqual(requests.map((r) => r.index).sort(), prints.sort())
  assert(requests.every((r) => r.kind === 'thumb'))
  const landed = await wall.locator('.pin:has(.wall-pencil) img').getAttribute('data-print-source')
  assert((await map.getAttribute('aria-description')).startsWith('第' + (Number(landed.slice(6)) + 1) + '张'))
  console.log('Wall map requests during 24 steps: 0, on release:', requests.length)
  requests.length = 0
  await down(point(0.8))
  await move(point(0.2))
  if (mobile) await touch('touchCancel')
  else {
    await page.keyboard.press('Escape')
    await move(point(0.42))
    await release()
  }
  await sample.waitFor({ state: 'detached' })
  await down(point(0.5))
  await page.locator('.wall-jump select').focus()
  await release()
  await page.evaluate(() =>
    document.addEventListener('gotpointercapture', (e) => e.target.releasePointerCapture(e.pointerId), {
      once: true,
    }),
  )
  await down(point(0.6))
  await move(point(0.4))
  await move(point(0.25))
  await release()
  assert.deepEqual(await location(), end)
  assert.deepEqual(requests, [])
  // Simulate a final move lost to event coalescing. Release at a different
  // location from the last preview and check that it is the only jump.
  await down(point(0.66))
  await page.evaluate(() =>
    window.addEventListener('pointermove', (e) => e.stopImmediatePropagation(), {
      capture: true,
      once: true,
    }),
  )
  await move(point(0.21))
  await release()
  const fast = await location()
  assert(fast.x > 5 && fast.x < 9 && fast.y < 7)
  await ready()
  assert(requests.every((r) => r.index < count / 2))
  // Keyboard input interrupts a pending jump without later reverting zoom.
  await down(point(0.75))
  await page.keyboard.press('Equal')
  const zoomed = await location()
  assert.equal(zoomed.zoom, 1.2)
  await release()
  assert.deepEqual(await location(), zoomed)
  await down(point(0.8))
  await release()
  const tapped = await location()
  assert(tapped.zoom === zoomed.zoom && tapped.x > 28)
  await map.press('Enter')
  const middle = await location()
  assert(middle.x > 18 && middle.x < 20 && middle.y > 13 && middle.y < 15)
  const motion = () =>
    wall
      .locator('.instant-paper')
      .first()
      .evaluate((el) => getComputedStyle(el).animationPlayState)
  if (mobile) {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.getByRole('button', { name: '打开菜单' }).click()
    await page.locator('.top.expanded').waitFor()
    assert.equal(await motion(), 'paused')
    await page.keyboard.press('Escape')
    await page.locator('.top.expanded').waitFor({ state: 'detached' })
  }
  await wall.locator('.pin:has(.wall-pencil) button').click()
  await page.locator('dialog.pv [data-slot="0"] .pv-loaded').waitFor()
  assert.equal(await motion(), 'paused')
  await page.goBack()
  await page.locator('dialog.pv').waitFor({ state: 'detached' })
  assert.equal(await motion(), 'running')
  assert.deepEqual(await location(), middle)
  if (mobile) await page.emulateMedia({ reducedMotion: 'reduce' })
  await map.press('ArrowRight')
  const pan = await location()
  assert(pan.x > middle.x)
  // Panning the paper itself must still follow the pointer before release.
  const paper = await wall.boundingBox()
  const center = { x: paper.x + paper.width / 2, y: paper.y + paper.height / 2 }
  await down(center)
  await move({ ...center, x: center.x - 80 })
  await page.waitForFunction(
    (t) => document.querySelector('.wall-plane').style.transform !== t,
    pan.transform,
  )
  await release()
  assert((await location()).x > pan.x)
  await ready()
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
    [390, 844],
    [1440, 900],
  ]) {
    const mobile = width === 390
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: mobile ? 2 : 1,
      isMobile: mobile,
      hasTouch: mobile,
      reducedMotion: mobile ? 'reduce' : 'no-preference',
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(10000)
    const release = Promise.withResolvers()
    const errors = [],
      requests = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'connection', { value: { effectiveType: '4g', downlink: 5 } }),
    )
    await page.route('**/*', async (route) => {
      const path = route.request().url()
      if (!path.startsWith(url)) {
        errors.push('Unexpected remote request')
        return route.abort()
      }
      const match = /^\/prints\/(\d+)\/(thumb|display|original)\.webp$/.exec(new URL(path).pathname)
      if (!match) return route.continue()
      const [, n, kind] = match
      requests.push({ index: Number(n), kind })
      if (n === '0' && kind === 'display') await release.promise
      return route.fulfill({
        contentType: 'image/webp',
        headers: { 'Cache-Control': 'private, no-store' },
        body: kind === 'thumb' ? thumb : display,
      })
    })
    const get = (selector) => page.locator(selector)
    const developed = (selector) =>
      get(selector).evaluateAll((images) => Promise.all(images.map((img) => img.decode())))
    try {
      await page.goto(url + '#/kids', { waitUntil: 'domcontentloaded' })
      await get('.line-print[aria-current] .print-detail').waitFor()
      // Hold the current display beyond the ordinary neighbour timer.
      await page.waitForTimeout(1450)
      assert.deepEqual(
        requests.filter((r) => r.kind === 'display').map((r) => r.index),
        [0],
      )
      release.resolve()
      await page.waitForFunction(
        () => document.querySelectorAll('.line-print .print-detail.ready').length === 3,
      )
      await page.keyboard.press('End')
      await get('.line-print[aria-current] [data-print-source="frame-' + (count - 1) + '"]').waitFor()
      await get('.line-print[aria-current]').click()
      await get('.pv-film [aria-current]').waitFor()
      await developed('.pv-film img')
      await get('[data-slot="0"] .pv-loaded').waitFor()
      assert(!requests.some((r) => r.kind === 'original'))
      assert(
        !requests.some((r) => r.index > 2 && r.index < count - 50),
        'Unrelated film thumbnails on opening',
      )
      await page.keyboard.press('+')
      await get('[data-slot="0"] img[src$="original.webp"].pv-loaded').waitFor()
      assert.deepEqual(
        requests.filter((r) => r.kind === 'original').map((r) => r.index),
        [count - 1],
      )
      await page.goBack()
      await get('dialog.pv').waitFor({ state: 'detached' })
      const select = (mode) => get('main .scene-links a[href="#/kids/' + mode + '"]').click()
      requests.length = 0
      await select('index')
      await get('main .contact [data-place="' + (count - 1) + '"][aria-current]').waitFor()
      await developed('main .contact img')
      assert(
        requests.every((r) => r.index >= count - 100),
        'Unrelated index thumbnails',
      )
      requests.length = 0
      await select('wall')
      await get('main .pin.marked [data-print-source="frame-' + (count - 1) + '"]').waitFor()
      await developed('main .wall img')
      assert(
        requests.every((r) => r.index > count / 2),
        'The wall fetched its origin before locating the target',
      )
      // A manual pan has no marked photo to reframe on rotation. The wider
      // viewport must not permanently move the right-hand edge to the left.
      if (mobile) {
        await page.keyboard.press('End')
        await get('main .pin.marked').waitFor({ state: 'detached' })
        const pose = () => get('main .wall-plane').evaluate((el) => el.style.transform)
        const rotate = async (width, height) => {
          const before = await pose()
          await page.setViewportSize({ width, height })
          await page.waitForFunction(
            (previous) => document.querySelector('main .wall-plane').style.transform !== previous,
            before,
          )
        }
        const portrait = await pose()
        await rotate(height, width)
        const last = get('main .wall [data-print-source="frame-' + (count - 1) + '"]')
        assert(
          await last.evaluateAll(([img]) => {
            if (!img) return false
            const wall = img.closest('.wall').getBoundingClientRect()
            const rect = img.getBoundingClientRect()
            const x = rect.left + rect.width / 2
            const y = rect.top + rect.height / 2
            return x > wall.left && x < wall.right && y > wall.top && y < wall.bottom
          }),
          'Rotation lost the last print at the edge of the wall',
        )
        const landscape = await pose()
        await last.click()
        await get('dialog.pv [data-slot="0"] .pv-loaded').waitFor()
        await page.goBack()
        await get('dialog.pv').waitFor({ state: 'detached' })
        assert.equal(await pose(), landscape, 'Inspecting a print moved the wall')
        await rotate(width, height)
        assert.equal(await pose(), portrait, 'Rotating back shifted the wall')
        await rotate(height, width)
        await page.reload({ waitUntil: 'domcontentloaded' })
        await last.waitFor()
        assert.equal(await pose(), landscape, 'Reload after rotation shifted the wall')
        await rotate(width, height)
        assert.equal(await pose(), portrait, 'Reload lost the original viewport')
      }
      await select('index')
      const sheet = get('main .index-viewport')
      await sheet.evaluate((el) => (el.scrollTop = el.scrollHeight * 0.45))
      await get('main .contact [data-place="540"]').waitFor()
      await developed('main .contact img')
      requests.length = 0
      await get('main [aria-label="紧凑排列"]').click()
      await get('main .contact.dense [data-place="540"]').waitFor()
      await developed('main .contact img')
      assert(
        requests.every((r) => Math.abs(r.index - 540) < 130),
        'Density switch used the old pixel offset',
      )
      // A reader opening search to type a word should not have to download
      // a second screen. On a deliberate scroll keep the full virtual rail.
      requests.length = 0
      await page.goto(url + '?query#/find', { waitUntil: 'domcontentloaded' })
      await get('.finder-input').waitFor()
      await get('main .contact [data-place="0"]').waitFor()
      await developed('main .contact img')
      const opening = await sheet.evaluate((el) => {
        const bounds = el.getBoundingClientRect()
        const images = Array.from(el.querySelectorAll('img'))
        return {
          count: images.length,
          within: images.every((img) => img.getBoundingClientRect().top < bounds.top + bounds.height * 1.18),
          priority: images[0].fetchPriority,
        }
      })
      assert(opening.within && opening.count > 1)
      assert.equal(opening.priority, 'high')
      assert.equal(requests.filter((r) => r.kind === 'thumb').length, opening.count)
      await get('.finder-input').fill('样片 1187')
      await get('main .contact [data-print-source="frame-1187"]').waitFor()
      await get('.finder-input').fill('')
      await get('main .contact [data-place="0"]').waitFor()
      await sheet.evaluate((el) => {
        el.scrollTop = el.clientHeight * 1.5
      })
      await page.waitForFunction((n) => document.querySelectorAll('.contact img').length > n, opening.count)
      await get('main .contact button').first().press('End')
      await get('main .contact [data-place="1199"]:focus').waitFor()
      await developed('main .contact img')
      await page.goto(url + '?day#/dates/2025-12-31', { waitUntil: 'domcontentloaded' })
      await get('.day-density').click()
      await get('.ar-contact[data-dense="true"]').waitFor()
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight * 0.45))
      await get('.ar-contact [data-number="540"]').waitFor()
      await page.waitForFunction(() => scrollY > 0 && Math.abs(history.state.y - scrollY) < 2)
      const top = await page.evaluate(() => scrollY)
      requests.length = 0
      await page.reload({ waitUntil: 'domcontentloaded' })
      await get('.ar-contact [data-number="540"]').waitFor()
      await developed('.ar-contact img')
      assert(Math.abs((await page.evaluate(() => scrollY)) - top) < 2)
      assert(
        requests.every((r) => r.index > 300),
        'Reload fetched the start of the day',
      )
      // Decoded prints from the previous wall can be reused within a
      // document, even with no-store. Start with a fresh set of URLs.
      await page.goto(url + '?map#/kids/wall', { waitUntil: 'domcontentloaded' })
      await get('main .wall .pin').first().waitFor()
      await checkWallMap(page, mobile, requests)
      assert.deepEqual(errors, [])
      console.log('Gallery image requests passed at ' + width + 'px')
    } finally {
      release.resolve()
      await page.close()
    }
  }
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
