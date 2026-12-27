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
  for (const entry of ['home', 'restore', 'find', 'retry', 'kids/colors', 'opaque']) {
    const p = await browser.newPage({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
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
        if (entry === 'home' && sequence >= 3)
          return r.fulfill({
            json: { ...catalogue, photos: catalogue.photos.filter((p) => p.id !== 'h2') },
            headers,
          })
        return r.fulfill({ json: colors ? sheet : catalogue, headers })
      }
      if (url.endsWith('/rpc/childhood_public_film')) return r.fulfill({ body: 'null', headers })
      if (url.endsWith('/rpc/childhood_public_settings')) {
        copies++
        return r.fulfill({ json: settings, headers })
      }
      const name = new URL(url).pathname.slice(1)
      images.push(name)
      if (!permitted.test(name)) return r.abort()
      return r.fulfill({
        path: 'public/photos/' + name,
        headers:
          entry === 'opaque' ? { 'Access-Control-Allow-Origin': 'https://other.example.invalid' } : headers,
        contentType: 'image/webp',
      })
    })
    const target = entry === 'restore' ? 'h1' : 'h2'
    if (entry === 'restore') await p.addInitScript(() => history.replaceState({ slide: 1 }, ''))
    const beforeReact = p.waitForResponse(api, { timeout: 7000 })
    try {
      await p.goto(
        site.resolvedUrls.local[0] + '#/' + (colors ? 'kids/colors' : entry === 'find' ? 'find' : ''),
        {
          waitUntil: 'commit',
        },
      )
      await beforeReact
      assert.equal(await p.locator('#root:empty').count(), 1)
      assert.deepEqual(images, [])
    } finally {
      resolve()
    }
    if (entry === 'retry') await p.getByRole('button', { name: '重新加载' }).click()
    if (entry === 'find') await p.locator('.contact button').first().waitFor()
    else if (colors) {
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
      assert.equal(
        images.filter((name) => name === target + '.webp').length,
        1,
        'only one request for the no-store cover',
      )
    }
    assert.equal(reads, entry === 'retry' ? 2 : 1)
    assert.equal(copies, reads)
    if (entry === 'home') {
      // Coalesce only notifications arriving before dispatch. A later revocation
      // must win even if the older authorized response arrives after it.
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
      } finally {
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
  assert.deepEqual(errors, [])
  console.log(
    'Connected opening, curated cover, coalesced refresh, late response after revocation, saved position, retry, colour sheet, resize and inaccessible pigments passed',
  )
} finally {
  await browser?.close()
  await site?.close()
  await rm(scratch, { recursive: true, force: true })
}
