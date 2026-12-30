// Exercise the connected HTML build without a database, accounts or a network.
// Hold the React chunk to make the order of these requests deterministic.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { build, preview } from 'vite'

const host = 'https://read.example.invalid'
const api = host + '/functions/v1/archive'
process.env.VITE_SUPABASE_URL = host
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_1234567890'
process.env.VITE_PUBLIC_ARCHIVE_URL = api
const scratch = await mkdtemp(join(import.meta.dirname, 'speed', '.arrival-'))
const vite = {
  configLoader: 'native',
  cacheDir: join(scratch, 'cache'),
  envDir: false,
  build: { outDir: join(scratch, 'site') },
}
const date = '2024-01-12'
const published = { visibility: 'public', publishedAt: '2024-01-12T00:00:00Z' }
const print = (id) => ({
  ...published,
  id,
  albumId: date,
  takenAt: date,
  width: 1672,
  height: 941,
  title: id,
  photographerType: 'teacher',
  src: host + '/' + id + '.webp',
  thumbSrc: host + '/' + id + '-t.webp',
  srcSet: host + '/' + id + '-t.webp 320w, ' + host + '/' + id + '.webp 1672w',
})
const catalogue = {
  albums: [{ ...published, id: date, date }],
  photos: [
    print('h1'),
    print('h2'),
    { ...print('h3'), visibility: 'private' },
    { ...print('h4'), revokedAt: published.publishedAt },
  ],
  children: [],
}
const sheet = {
  ...catalogue,
  photos: [
    ...catalogue.photos,
    ...['k1', 'k2', 'k3'].map((id) => ({
      ...print(id),
      photographerType: 'child',
      width: 762,
      height: 508,
      srcSet: host + '/' + id + '-t.webp 480w, ' + host + '/' + id + '.webp 762w',
    })),
  ],
}
const settings = { covers: ['h3', 'h4', 'h2', 'h1'], intro: '一页', letter: '你好' }
const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }
const errors = []
let site, browser
try {
  await build({ ...vite, logLevel: 'error' })
  site = await preview({ ...vite, base: '/Childhood/', preview: { host: '127.0.0.1', port: 0 } })
  const local = new URL(site.resolvedUrls.local[0]).origin
  browser = await chromium.launch({
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--proxy-server=http://offline.invalid:1',
      '--proxy-bypass-list=<-loopback>;' + local,
    ],
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const entry of [
    'home',
    'restore',
    'find',
    'retry',
    'kids/colors',
    'opaque',
    'admin',
    'map',
    'transfer',
    'handoff',
    'quicknav',
    'timeline',
    'cors',
    'back',
  ]) {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: entry === 'timeline' ? 'no-preference' : 'reduce',
      serviceWorkers: 'block',
    })
    await p.routeWebSocket('**/*', (socket) => socket.close())
    await p.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === local) return route.continue()
      errors.push('Unexpected origin')
      return route.abort()
    })
    p.on('pageerror', (e) => errors.push(e.message))
    const colors = entry === 'kids/colors' || entry === 'opaque'
    const permitted = colors ? /^k[123](-t)?\.webp$/ : /^h[12](-t)?\.webp$/
    const images = []
    let reads = 0,
      copies = 0
    const { promise, resolve } = Promise.withResolvers()
    const older = Promise.withResolvers()
    const catalogModule = Promise.withResolvers()
    const late = Promise.withResolvers()
    const next = Promise.withResolvers()
    const timeline = entry === 'timeline'
    if (timeline)
      await p.route(local + '/**/homeMotion-*.js', async (r) => {
        await late.promise
        await r.continue()
      })
    const transfer = entry === 'transfer'
    if (transfer || timeline)
      await p.addInitScript(() => {
        Object.defineProperty(navigator, 'connection', { value: { saveData: true } })
      })
    let filmOutage = entry === 'retry' || entry === 'cors'
    if (filmOutage) {
      const ext = entry === 'retry' ? 'css' : 'js'
      await p.route(local + '/**/AmbientFilm-*.' + ext, (r) =>
        filmOutage ? r.fulfill({ status: 503 }) : r.continue(),
      )
    }
    const denied = entry === 'cors'
    const back = entry === 'back'
    const studio = entry === 'admin'
    const guide = entry === 'map'
    const handoff = entry === 'handoff'
    const search = entry === 'find' || entry === 'quicknav'
    await p.route(local + '/**/arrival-*.js', async (r) => {
      await catalogModule.promise
      await r.continue()
    })
    await p.route(local + '/**/runtime-*.js', async (r) => {
      await promise
      await r.continue()
    })
    await p.route(host + '/**', async (r) => {
      const url = r.request().url()
      if (url === api) {
        const sequence = ++reads
        if (entry === 'retry' && sequence === 1) return r.fulfill({ status: 503, headers })
        if (entry === 'home' && sequence === 2) await older.promise
        if (back && sequence === 2) await next.promise
        if ((entry === 'home' && sequence >= 3) || ((back || handoff) && sequence >= 2))
          return r.fulfill({
            json: { ...catalogue, photos: catalogue.photos.filter((p) => p.id !== 'h2') },
            headers,
          })
        return r.fulfill({ json: colors ? sheet : catalogue, headers })
      }
      if (url.endsWith('/rpc/childhood_public_film')) return r.fulfill({ body: 'null', headers })
      if (url.endsWith('/rpc/childhood_public_settings')) {
        copies++
        if (search || (entry === 'home' && copies === 3)) await late.promise
        return r.fulfill({ json: settings, headers })
      }
      const name = new URL(url).pathname.slice(1)
      images.push(name)
      if (denied && images.filter((n) => n === name).length === 1) return r.abort('failed')
      if (transfer && name === 'h2.webp') await late.promise
      if (transfer && name === 'h1.webp') await next.promise
      if (!permitted.test(name)) return r.abort()
      return r.fulfill({
        path: 'public/photos/' + name,
        headers:
          entry === 'opaque' ? { 'Access-Control-Allow-Origin': 'https://other.example.invalid' } : headers,
        contentType: 'image/webp',
      })
    })
    const target = entry === 'restore' || handoff ? 'h1' : 'h2'
    if (entry === 'restore') await p.addInitScript(() => history.replaceState({ slide: 1 }, ''))
    const copyURL = host + '/rest/v1/rpc/childhood_public_settings'
    const beforeCode = guide
      ? p.waitForRequest(local + '/**/Atlas-*.js', { timeout: 7000 })
      : studio
        ? p.waitForRequest(local + '/**/AdminGate-*.js', { timeout: 7000 })
        : Promise.all([
            p.waitForResponse(api, { timeout: 7000 }),
            search
              ? p.waitForRequest(copyURL, { timeout: 7000 })
              : p.waitForResponse(copyURL, { timeout: 7000 }),
          ])
    const initial = handoff ? 'h2' : target
    const prints = [initial + '-t.webp', initial + '.webp']
    const early = entry === 'home' || entry === 'restore' || handoff || timeline || back || denied
    const beforeReact = denied
      ? Promise.all(
          prints.map((name) =>
            p.waitForEvent('requestfailed', {
              predicate: (req) => req.url() === host + '/' + name,
              timeout: 7000,
            }),
          ),
        )
      : transfer
        ? Promise.all(prints.map((name) => p.waitForRequest(host + '/' + name, { timeout: 7000 })))
        : early &&
          Promise.all(
            prints.map((name) =>
              p.waitForResponse(host + '/' + name, { timeout: 7000 }).then((response) => response.finished()),
            ),
          )
    try {
      await p.goto(
        site.resolvedUrls.local[0] +
          '#/' +
          (colors ? 'kids/colors' : studio || guide || entry === 'find' ? entry : ''),
        {
          waitUntil: 'commit',
        },
      )
      await beforeCode
      assert.deepEqual(images, [], 'Do not guess a media URL before permission filtering')
      catalogModule.resolve()
      if (beforeReact) await beforeReact
      assert.equal(await p.locator('#root:empty').count(), 1)
      if (entry === 'home') {
        assert.equal(
          await p
            .locator(
              'link[rel="modulepreload"][href*="/Home-"],link[rel="modulepreload"][href*="/homeMotion-"]',
            )
            .count(),
          0,
          'Leave the first round trip for the menu and the selected photo',
        )
      }
      assert.deepEqual(
        images.slice().sort(),
        early || transfer ? prints : [],
        'Only the authorized initial cover',
      )
      if (handoff)
        await p.evaluate(() => {
          location.hash = '#/admin'
        })
    } finally {
      catalogModule.resolve()
      resolve()
    }
    if (entry === 'retry') await p.getByRole('button', { name: '重新加载' }).click()
    if (search) {
      // A slow letter must not hold the search room hostage, but the
      // home route still waits for its real selection of covers.
      try {
        if (entry === 'quicknav') {
          await p.locator('.opening-wait[data-room="#/"]').waitFor({ timeout: 5500 })
          await p.keyboard.press('/')
        }
        await p.locator('.contact button').first().waitFor({ timeout: 6000 })
        await p.evaluate(() => {
          location.hash = '#/'
        })
        await p.locator('.opening-wait[data-room="#/"]').waitFor({ timeout: 3000 })
        assert.equal(await p.locator('.hero').count(), 0)
      } finally {
        late.resolve()
      }
    }
    if (transfer) {
      try {
        await p.locator('.hero[data-phase=preview] .live img').waitFor({ state: 'attached', timeout: 7000 })
      } finally {
        late.resolve()
      }
    }
    if (timeline) {
      // The scroll choreography is still on the wire. The complete
      // opening, including both original durations, is already available.
      try {
        await p.locator('.home[data-still] .hero[data-phase=ready] .mast').waitFor({ timeout: 6500 })
        const timings = await p.evaluate(() =>
          ['.hero .frames', '.hero .live.first', '.hero .live.first img'].map((q) => {
            const style = getComputedStyle(document.querySelector(q))
            return [style.animationName, style.animationDuration]
          }),
        )
        assert.deepEqual(timings, [
          ['first-exposure', '2.5s'],
          ['focus-cover', '2.1s'],
          ['inhale', '16s'],
        ])
      } finally {
        late.resolve()
      }
      await p.locator('.home:not([data-still]) .story-note').waitFor({ timeout: 5000 })
    }
    if (guide) {
      await p.locator('.atlas-sea[data-painted]').waitFor({ timeout: 7500 })
      await p.evaluate(() => window.dispatchEvent(new Event('online')))
      const sheets = () =>
        p.evaluate(() =>
          performance
            .getEntriesByType('resource')
            .filter((r) => /\/(vertical|lights|island|harbor)-.*\.(avif|webp)$/.test(r.name))
            .map((r) => r.name.split('/').pop().split('-')[0]),
        )
      assert.deepEqual(await sheets(), ['vertical'])
      await p.locator('.atlas-hour').click()
      await p.locator('.atlas[data-dusk]').waitFor()
      assert.deepEqual(await sheets(), ['vertical', 'lights'])
      assert.deepEqual([reads, copies, images.length], [0, 0, 0])
      await p.locator('a.brand').click()
    }
    if (studio || handoff) {
      await p.locator('.adm-login button:enabled').waitFor({ timeout: 8000 })
      await p.evaluate(() => window.dispatchEvent(new Event('online')))
      assert.deepEqual([reads, copies, images.length], handoff ? [1, 1, 2] : [0, 0, 0])
      await p.getByRole('link', { name: '返回网站' }).click()
    }
    if (colors) {
      const picker = p.locator('.picker img[data-print-source]')
      if (entry === 'opaque') {
        await p.getByText('此图暂时无法取色，可换一张').waitFor()
        await picker.evaluate((img) => img.decode())
        assert(await picker.evaluate((img) => img.naturalWidth > 0))
      } else {
        await p.locator('.drop').waitFor()
        await p
          .locator('.pigment-roll img')
          .evaluateAll((images) => Promise.all(images.map((img) => img.decode())))
        for (let i = 0; i < 6; i++) {
          const next = p.locator('.pigment-roll button').nth(i % 2)
          const id = await next.getAttribute('data-id')
          await next.click()
          assert.equal(await picker.getAttribute('data-print-source'), id)
          await p.locator('.drop').waitFor()
        }
        assert.deepEqual(images.slice().sort(), ['k1-t.webp', 'k2-t.webp', 'k3-t.webp'])
        await p.setViewportSize({ width: 1440, height: 900 })
        await p.locator('.picker .print-detail.ready').waitFor()
        assert.equal(images.length, 4)
        assert.equal(images.at(-1), (await picker.getAttribute('data-print-source')) + '.webp')
      }
    } else {
      const image = p.locator('.hero[data-phase=ready] .live img')
      await image.waitFor()
      assert.equal(await image.getAttribute('alt'), target)
      if (early || transfer) {
        if (denied) {
          assert.equal(await image.getAttribute('crossorigin'), null)
          assert.deepEqual(
            images.filter((name) => prints.includes(name)).sort(),
            [...prints, ...prints].sort(),
          )
        } else assert.deepEqual(images.filter((name) => prints.includes(name)).sort(), prints)
      }
      assert.equal(
        images.filter((name) => name === target + '.webp').length,
        denied ? 2 : 1,
        'only one request for the no-store cover per allowed mode',
      )
    }
    if (filmOutage) {
      const retryFilm = p.getByRole('button', { name: '重试加载视频工具' })
      await retryFilm.waitFor({ timeout: 6000 })
      assert(await p.locator('.hero .mast').isVisible())
      filmOutage = false
      await retryFilm.click()
      const projector = p.locator('.hero .film-light')
      await projector.waitFor({ state: 'attached', timeout: 6000 })
      assert.equal(await projector.evaluate((node) => getComputedStyle(node).position), 'absolute')
    }
    assert.equal(reads, entry === 'retry' || handoff ? 2 : 1)
    assert.equal(copies, reads)
    if (back) {
      await p.evaluate(() => {
        location.hash = '#/admin'
      })
      await p.locator('.adm-login button:enabled').waitFor()
      await p.evaluate(() => window.dispatchEvent(new Event('online')))
      assert.equal(reads, 1)
      const resumed = p.waitForRequest(api)
      try {
        await p.goBack()
        await resumed
        await p.locator('.opening-wait').waitFor()
        assert.equal(await p.locator('.hero').count(), 0)
      } finally {
        next.resolve()
      }
      await p.locator('.hero[data-phase=ready] .live img[alt="h1"]').waitFor()
      assert.deepEqual([reads, copies, images.filter((n) => n === 'h2.webp').length], [2, 2, 1])
    }
    if (transfer) {
      // Reuse the exact proof and full exposure across picker, viewer and zoom.
      await p.locator('.take-up').click()
      await p
        .locator('.negative-strip img')
        .first()
        .evaluate((image) => image.decode())
      await p.keyboard.press('Escape')
      await p.locator('.frame-info').click()
      await p.locator('.pv-slide[data-slot="0"] img.pv-loaded').waitFor()
      await p.getByRole('button', { name: '放大', exact: true }).click()
      await p.locator('.pv-stage[data-zoomed=true]').waitFor()
      await p.locator('.pv-loading').waitFor({ state: 'hidden' })
      assert.deepEqual(images.filter((name) => prints.includes(name)).sort(), prints)
      await p.keyboard.press('Escape')
      await p.keyboard.press('Escape')
      await p.locator('.pv[open]').waitFor({ state: 'hidden' })
      // Hold the next exposure. Its number is announced only after a delay,
      // and only the existing picture can be active until it decodes.
      const turning = p.locator('.winding-note')
      try {
        await p.getByRole('button', { name: '下一张封面' }).click()
        await turning.getByText('正在显影').waitFor({ timeout: 4000 })
        assert.equal(await p.locator('.hero .live img').getAttribute('alt'), 'h2')
      } finally {
        next.resolve()
      }
      await p.locator('.hero .live img[alt="h1"]').waitFor()
      assert.equal(await turning.innerText(), '')
      const usedEngine = () =>
        p.evaluate(() =>
          performance
            .getEntriesByType('resource')
            .some((r) => r.name.includes('/homeMotion-') || r.name.includes('/gsap-')),
        )
      assert(!(await usedEngine()))
      await p.emulateMedia({ reducedMotion: 'no-preference' })
      await p.waitForFunction(() =>
        performance.getEntriesByType('resource').some((r) => r.name.includes('/homeMotion-')),
      )
      await p.evaluate(() => scrollTo(0, Math.round(innerHeight * 0.55)))
      await p.locator('.hero[data-print]').waitFor({ state: 'attached' })
      assert(await usedEngine())
      // A metered cover can become the first search hit. The magnifier
      // and the print must use the same request even for no-store images.
      await p.evaluate(() => {
        location.hash = '#/find'
      })
      const result = p.locator('.contact img[data-print-source=h2]')
      await result.evaluate((img) => img.decode())
      const beforeFilter = images.filter((name) => name === 'h2-t.webp').length
      await p.locator('.finder-input').fill('h2')
      const magnifier = p.locator('.magnifier img[src$="/h2-t.webp"]')
      await magnifier.evaluate((img) => img.decode())
      await result.evaluate((img) => img.decode())
      assert.equal(await magnifier.getAttribute('crossorigin'), await result.getAttribute('crossorigin'))
      assert.equal(images.filter((name) => name === 'h2-t.webp').length, beforeFilter)
    }
    if (entry === 'home') {
      // A completed responsive cover can be released without evicting the
      // browser's live document entry. It must not keep loading offscreen.
      const before = images.filter((name) => name === 'h2.webp').length
      const old = await p.locator('.hero .live img').elementHandle()
      await p.evaluate(() => {
        location.hash = '#/map'
      })
      await p.locator('.atlas').waitFor()
      assert.equal(await old.evaluate((img) => img.isConnected || !!img.srcset), false)
      await old.dispose()
      await p.setViewportSize({ width: 844, height: 390 })
      await p.setViewportSize({ width: 390, height: 844 })
      await p.goBack()
      await p.locator('.hero[data-phase=ready] .live img[alt="h2"]').waitFor()
      assert.equal(images.filter((name) => name === 'h2.webp').length, before)
      assert.deepEqual([reads, copies], [1, 1])
      // Coalesce only notifications arriving before dispatch. A later revocation
      // must win even if the older authorized response arrives after it.
      await p.locator('.frame-info').click()
      await p.locator('.pv[open][data-print-id=h2]').waitFor()
      await p.keyboard.press('l')
      await p.locator('.optics-body[data-ready]').waitFor()
      const pending = p.waitForRequest(api, { timeout: 7000 })
      await p.evaluate(() => {
        window.dispatchEvent(new Event('online'))
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
      })
      const oldRequest = await pending
      const cover = p.locator('.hero[data-phase=ready] .live img')
      try {
        await p.evaluate(() => window.dispatchEvent(new Event('online')))
        await p.locator('.hero[data-phase=ready] .live img[alt="h1"]').waitFor({ timeout: 7000 })
        // The letter for this read is still pending. A removed cover must
        // already have vanished from the page and any active viewer.
        assert.equal(await p.locator('.hero img[alt="h2"]').count(), 0)
        assert.equal(await p.locator('.pv[open]').count(), 0)
        assert.equal(await p.locator('.optics').count(), 0)
      } finally {
        late.resolve()
        older.resolve()
      }
      await (await oldRequest.response()).finished()
      await p.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      )
      assert.equal(reads, 3)
      assert.equal(copies, reads)
      assert.equal(await cover.getAttribute('alt'), 'h1')
      assert.equal(images.filter((name) => name === 'h2.webp').length, 1)
    }
    assert(!images.some((name) => !permitted.test(name)), 'No private or revoked file requests')
    await p.close()
  }
  // If the browser loses the very first JS bundle there is no React root
  // to show the ordinary retry screen. Preserve the chosen route on reload.
  const cold = await browser.newPage({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
  await cold.route('**/*', (r) => {
    if (new URL(r.request().url()).origin === local) return r.continue()
    errors.push('Unexpected origin on direct admin retry')
    return r.abort()
  })
  const runtime = local + '/**/runtime-*.js'
  await cold.route(runtime, (r) => r.abort())
  await cold.goto(site.resolvedUrls.local[0] + '#/admin', { waitUntil: 'domcontentloaded' })
  const reload = cold.getByRole('button', { name: /重新加载/ })
  await reload.waitFor({ timeout: 3000 })
  assert.equal(await cold.locator('#root:empty').count(), 1)
  await cold.unroute(runtime)
  await reload.click()
  await cold.locator('.adm-login button:enabled').waitFor({ timeout: 8000 })
  assert.equal(await cold.locator('.opening-help:visible').count(), 0)
  await cold.close()
  assert.deepEqual(errors, [])
  console.log(
    'Studio handoff and Back, entry retry, cover fallback, slow copy and scroll engine, connected opening, curated cover, coalesced refresh, late response after revocation, saved position, retry, colour sheet, resize and inaccessible pigments passed',
  )
} finally {
  await browser?.close()
  await site?.close()
  await rm(scratch, { recursive: true, force: true })
}
