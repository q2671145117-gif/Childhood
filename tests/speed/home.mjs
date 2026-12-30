// Node 24 + Chrome. A production-mode in-memory bundle, loopback HTTP only.
// Run from the project root. --baseline reads only the previous photo-loading code.
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { extname, join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'
import { chromium } from 'playwright'
import { build } from 'vite'

const baseline = process.argv[2] === '--baseline'
assert.equal(process.argv.length, baseline ? 3 : 2)
const previous = 'ca38091050ee5f021b84255ddda595f292da3705'
const paths = ['src/PhotoRibbon.tsx', 'src/Diptychs.tsx', 'src/cloud/arrival.ts']
const original = {
  name: 'previous-photo-loaders',
  enforce: 'pre',
  load(file) {
    const path = relative(process.cwd(), file).replaceAll('\\', '/')
    if (paths.includes(path)) {
      const source = execFileSync('git', ['show', previous + ':' + path], {
        windowsHide: true,
        encoding: 'utf8',
        timeout: 3000,
        env: { ...process.env, GIT_NO_LAZY_FETCH: '1' },
      })
      if (path !== 'src/cloud/arrival.ts') return source
      // Preserve the old reader's dispatch and coalescing behaviour while
      // adapting its single tuple to the two independent reads used today.
      return (
        source.replace('export function readExhibition(', 'function previousRead(') +
        `
        export function discardOpening() {}
        export async function readExhibition(archive) {
          const [catalogue,settings] = await previousRead(archive)
          return {catalogue,settings}
        }`
      )
    }
  },
}
const cacheDir = await mkdtemp(join(import.meta.dirname, '.cache-'))
const assets = new Map()
const date = '2025-01-01'
const published = { visibility: 'public', publishedAt: date + 'T12:00:00Z' }
const variants = { thumb: 384, medium: 1280, display: 1920 }
const media = '/functions/v1/archive/photo/'
const photos = Array.from({ length: 48 }, (_, n) => {
  const id = 'sample-' + n
  const base = media + n + '/'
  return {
    ...published,
    id,
    title: id,
    takenAt: date,
    albumId: date,
    width: 1920,
    height: 1080,
    photographerType: n % 2 ? 'child' : 'teacher',
    src: base + 'display.webp',
    thumbSrc: base + 'thumb.webp',
    srcSet: Object.entries(variants)
      .map(([kind, w]) => base + kind + '.webp ' + w + 'w')
      .join(', '),
    ...(n === 44 ? { visibility: 'private' } : n === 46 ? { revokedAt: published.publishedAt } : {}),
  }
})
const catalog = { albums: [{ ...published, id: date, date }], children: [], photos }
const types = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
}
const archive = '/functions/v1/archive'
const settings = '/rest/v1/rpc/childhood_public_settings'
const film = '/rest/v1/rpc/childhood_public_film'
let browser, origin, revoked
const server = createServer((req, res) => {
  const path = req.url
  let data = assets.get(path)
  const type =
    path === '/Childhood/' ? 'text/html; charset=utf-8' : types[extname(path)] || 'application/json'
  if (path === archive)
    data = JSON.stringify(
      revoked ? { ...catalog, photos: photos.filter((p) => p.id !== 'sample-40') } : catalog,
    )
  if (path === settings)
    data = JSON.stringify({
      covers: ['sample-44', 'sample-46', 'sample-40', 'sample-42'],
      intro: '合成数据',
      letter: '合成数据',
    })
  if (path === film) data = 'null'
  if (!data) {
    res.writeHead(404).end()
    return
  }
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('Content-Type', type)
  if (typeof data === 'string') {
    data = gzipSync(data)
    res.setHeader('Content-Encoding', 'gzip')
  }
  res.setHeader('Content-Length', data.length)
  res.end(data)
})

async function prepare() {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = 'http://127.0.0.1:' + server.address().port
  process.env.VITE_SUPABASE_URL = origin
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_synthetic_123456'
  process.env.VITE_PUBLIC_ARCHIVE_URL = origin + archive
  const bundle = await build({
    cacheDir,
    logLevel: 'error',
    configLoader: 'native',
    envDir: false,
    plugins: baseline ? [original] : [],
    build: { write: false, copyPublicDir: false, outDir: join(cacheDir, 'unused') },
  })
  for (const chunk of bundle.output) {
    const path = chunk.fileName === 'index.html' ? '/Childhood/' : '/Childhood/' + chunk.fileName
    let body = chunk.type === 'chunk' ? chunk.code : chunk.source
    if (baseline && path === '/Childhood/') {
      // The old module starts its own two requests. Do not also issue the
      // current inline pair, which it would never claim.
      const early = bundle.output.find((entry) => entry.type === 'chunk' && entry.name === 'arrival')
      body = String(body).replace(
        /<script id="first-light">[\s\S]*?<\/script>/,
        '<script type="module" async crossorigin src="./' + early.fileName + '"></script>',
      )
    }
    assets.set(path, body)
  }
  // The sunlight CSS uses the two bundled illustrations as texture, independently of the archive.
  for (const file of [
    'lens.svg',
    'apple-touch-icon.png',
    'films/paper-plane.webm',
    'films/paper-plane.mp4',
    'photos/k9-t.webp',
    'photos/k12-t.webp',
  ])
    assets.set('/Childhood/' + file, await readFile('public/' + file))
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) =>
      /^(path|systemroot|windir|temp|tmp|userprofile|localappdata|appdata|home|lang)$/i.test(key),
    ),
  )
  browser = await chromium.launch({
    env,
    executablePath: process.env.CHROME_PATH || undefined,
    args: [
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--proxy-server=http://offline.invalid:1',
      '--proxy-bypass-list=<-loopback>;' + origin,
    ],
  })
  const canvas = await browser.newPage({ offline: true })
  for (const [kind, width] of Object.entries(variants)) {
    const raw = await canvas.evaluate((width) => {
      const c = document.createElement('canvas')
      c.width = width
      c.height = (width * 9) / 16
      const ctx = c.getContext('2d')
      for (let y = 0; y < 54; y++)
        for (let x = 0; x < 96; x++) {
          ctx.fillStyle = 'hsl(' + ((x * 127 + y * 61 + x * y) % 360) + ' 60% ' + (35 + ((x + y) % 30)) + '%)'
          ctx.fillRect((x * width) / 96, (y * width) / 96, Math.ceil(width / 96), Math.ceil(width / 96))
        }
      return c.toDataURL('image/webp', 0.82).split(',')[1]
    }, width)
    const data = Buffer.from(raw, 'base64')
    for (let i = 0; i < photos.length; i++) assets.set(media + i + '/' + kind + '.webp', data)
  }
  await canvas.close()
  console.log(
    JSON.stringify({
      baseline,
      node: process.version,
      chrome: browser.version(),
      count: photos.length,
      bytes: Object.fromEntries(
        Object.keys(variants).map((k) => [k, assets.get(media + '0/' + k + '.webp').length]),
      ),
    }),
  )
}

async function visit(width, dpr, saver, trial, effectiveType = '4g') {
  revoked = false
  const mobile = width === 390
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 900 },
    deviceScaleFactor: dpr,
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: saver ? 'reduce' : 'no-preference',
    serviceWorkers: 'block',
  })
  const requests = []
  let unexpected = 0
  try {
    await context.routeWebSocket('**/*', (socket) => {
      unexpected++
      return socket.close()
    })
    await context.route('**/*', (route) => {
      const req = route.request()
      const url = new URL(req.url())
      const path = url.pathname
      const allow =
        url.origin === origin &&
        !url.search &&
        !url.username &&
        !url.password &&
        ((req.method() === 'GET' && (assets.has(path) || path === archive)) ||
          (req.method() === 'POST' && [settings, film].includes(path) && req.postData() === '{}'))
      if (!allow || /^\/functions\/v1\/archive\/photo\/(44|46)\//.test(path)) {
        console.error('Blocked request', req.method(), url.origin === origin ? path : 'outside fixture')
        unexpected++
        return route.abort('blockedbyclient')
      }
      requests.push(path)
      return route.continue()
    })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror', (e) => {
      console.error('Browser error', e.name)
      unexpected++
    })
    const inFlight = new Set()
    page.on('request', (request) => inFlight.add(request))
    page.on('requestfinished', (request) => inFlight.delete(request))
    page.on('requestfailed', (request) => inFlight.delete(request))
    const settle = async () => {
      for (let i = 0; i < 80; i++) {
        const before = requests.length
        await page.waitForTimeout(160)
        if (!inFlight.size && requests.length === before) return
      }
      throw Error('Request budget exceeded')
    }
    const session = await context.newCDPSession(page)
    await session.send('Network.enable')
    await session.send('Network.emulateNetworkConditionsByRule', {
      matchedNetworkConditions: [
        { urlPattern: '', latency: 0, downloadThroughput: 375000, uploadThroughput: -1 },
      ],
    })
    const connection = { effectiveType, downlink: 3, rtt: 0, saveData: saver }
    await page.addInitScript((connection) => {
      Object.defineProperty(navigator, 'connection', { value: connection })
      const t = (window.timings = {})
      new MutationObserver(() => {
        if (document.querySelector('.hero .mast')) t.title ??= Math.round(performance.now())
        if (document.querySelector('.hero[data-phase="ready"]')) t.ready ??= Math.round(performance.now())
      }).observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['data-phase'],
      })
    }, connection)
    const count = (path) => requests.filter((p) => p === path).length
    const metrics = (lo, hi) => {
      const files = requests.filter(
        (p) => p.startsWith(media) && Number(p.split('/').at(-2)) >= lo && Number(p.split('/').at(-2)) <= hi,
      )
      return {
        requests: files.length,
        unique: new Set(files).size,
        bytes: files.reduce((n, path) => n + assets.get(path).length, 0),
        thumbs: files.filter((p) => p.endsWith('/thumb.webp')).length,
      }
    }
    await page.goto(origin + '/Childhood/#/', { waitUntil: 'domcontentloaded' })
    await page.locator('.hero[data-phase=ready] .live img').waitFor()
    assert.equal(await page.locator('.hero .live img').getAttribute('alt'), 'sample-40')
    assert.equal(count(archive), 1)
    assert.equal(count(settings), 1)
    assert.equal(metrics(0, 7).requests + metrics(12, 35).requests, 0)
    const cover = metrics(40, 40)
    assert.equal(cover.requests, cover.unique)
    if ((saver || effectiveType === '3g') && !baseline) {
      await page.locator('.story .memory').first().waitFor({ state: 'attached' })
      await settle()
      assert.equal(await page.locator('.story .memory img[src]').count(), 0)
      assert.equal(metrics(0, 47).requests, cover.requests, 'Stationary cover fetched other photos')
      assert.equal(count('/Childhood/photos/k9-t.webp') + count('/Childhood/photos/k12-t.webp'), 0)
      await page.evaluate(() => scrollBy({ top: 0.4 * innerHeight, behavior: 'instant' }))
      await page.waitForFunction(() => {
        const prints = [...document.querySelectorAll('.story .memory img[src]')]
        return (
          prints.length === 4 &&
          prints.every((img) => img.complete && img.naturalWidth && getComputedStyle(img).opacity === '1')
        )
      })
      if (effectiveType === '3g') {
        assert.equal(unexpected, 0)
        console.log(JSON.stringify({ width, dpr, saver, effectiveType, cover, developedOnScroll: 4 }))
        return
      }
    }
    const center = (selector) =>
      page.locator(selector).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    // Keep the desk out of range. Its camera and paper props deliberately
    // reuse several of these same thumbnails after the reader scrolls on.
    await page
      .locator('.duets')
      .evaluate((el) =>
        scrollBy({ top: el.getBoundingClientRect().top - innerHeight * 0.85, behavior: 'instant' }),
      )
    await page
      .locator('.duet-large .present img[src]')
      .first()
      .evaluate((img) => img.decode())
    await settle()
    const pair = metrics(0, 7)
    assert.equal(await page.locator('.indexes .desk-object img').count(), 0)
    assert.equal(pair.thumbs, baseline ? 8 : saver ? 2 : 4, 'Unexpected proof count at the entrance')
    await center('.ribbon-window')
    await page.locator('.ribbon[data-phase=ready]').waitFor()
    await settle()
    const visible = () =>
      page.evaluate(() => {
        const shots = Array.from(document.querySelectorAll('.ribbon-shot img')).filter((img) => {
          const box = img.getBoundingClientRect()
          return box.right > 0 && box.left < innerWidth
        })
        return shots.map((img) => ({
          ready: img.complete && img.naturalWidth > 0,
          width: Math.round(img.getBoundingClientRect().width),
          choice: img.currentSrc.split('/').at(-1),
        }))
      })
    const shots = await visible()
    assert(shots.length >= 4 && shots.every((s) => s.ready))
    const ribbon = metrics(12, 35)
    // This fixture uses one 16:9 shot per slot. At 1x a 390px phone needs
    // 375 source pixels. At 2x and on desktop preserve the sharper candidate.
    if (!baseline) {
      assert(shots.every((shot) => shot.choice === (shot.width * dpr <= 384 ? 'thumb.webp' : 'medium.webp')))
      assert.equal(ribbon.requests, ribbon.unique)
    }
    const timings = await page.evaluate(() => window.timings)
    const result = {
      width,
      dpr,
      saver,
      trial,
      ...timings,
      cover,
      pair,
      ribbon,
      visible: shots.length,
      choice: shots[0].choice,
      slot: shots[0].width,
    }
    console.log(JSON.stringify(result))
    if (trial === 1) {
      // These interactions are outside the measured window. Check that saved
      // bandwidth did not trade away author selection or visibility after a resize.
      await center('.duet')
      await page.getByRole('button', { name: '下一对照片' }).click()
      await page.waitForFunction(() =>
        ['sample-2', 'sample-3'].every((id) => {
          const image = document.querySelector('.duet .present img[data-print-source="' + id + '"]')
          return image?.complete && image.naturalWidth
        }),
      )
      await page.getByRole('button', { name: '换个视角' }).click()
      await page
        .locator('.duet:not([data-turning]) .duet-large .present img[data-print-source="sample-3"]')
        .waitFor()
      await page.getByRole('button', { name: '上一对照片' }).click()
      await page
        .locator('.duet-large .present img[data-print-source="sample-1"]')
        .evaluate((img) => img.decode())
      await center('.ribbon-window')
      const first = page.locator('.ribbon-strip').first().locator('button:not([aria-hidden])').first()
      await first.focus()
      await page.keyboard.press('ArrowLeft')
      await page.waitForFunction(() => document.activeElement?.dataset.index === '11')
      if (!baseline) {
        assert(
          await first.evaluate((button) =>
            [...button.closest('.ribbon-strip').querySelectorAll('img')].every((img) => {
              const { left, right } = img.getBoundingClientRect()
              return right <= 0 || left >= innerWidth || img.complete || img.loading === 'eager'
            }),
          ),
          'A keyboard jump should immediately load its visible frames',
        )
      }
      await settle()
      assert((await visible()).every((s) => s.ready))
      if (mobile && dpr === 1) {
        await page.setViewportSize({ width: 520, height: 844 })
        await center('.ribbon-window')
        await settle()
        const enlarged = await visible()
        assert(
          enlarged.length >= 4 &&
            enlarged.every((s) => s.ready && s.width > 384 && s.choice === 'medium.webp'),
        )
      }
      if (!baseline) {
        assert.equal(metrics(42, 42).requests, 0, 'Offscreen cover stole bandwidth from the album')
        if (!saver) {
          await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
          await page.locator('.frames .standby img').evaluate((img) => img.decode())
          assert.equal(metrics(42, 42).requests, 1, 'Return to the cover should rearm anticipation')
        }
      }
      revoked = true
      await page.evaluate(() => {
        window.dispatchEvent(new Event('online'))
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
      })
      await page.locator('.hero[data-phase=ready] .live img[alt="sample-42"]').waitFor({ state: 'attached' })
      assert.equal(count(archive), baseline ? 3 : 2)
      assert.equal(count(settings), baseline ? 3 : 2)
    }
    assert.equal(unexpected, 0)
    return result
  } finally {
    await context.close()
  }
}

try {
  await prepare()
  // Isolate the connection type with motion on, data saver off and otherwise identical throughput.
  if (!baseline) await visit(390, 3, false, 1, '3g')
  for (const [width, dpr, save] of [
    [390, 1, false],
    [390, 2, true],
    [1440, 1, false],
  ])
    for (let i = 1; i <= 3; i++) await visit(width, dpr, save, i)
} finally {
  await browser?.close()
  if (server.listening) await new Promise((resolve) => server.close(resolve))
  await rm(cacheDir, { recursive: true, force: true })
}
