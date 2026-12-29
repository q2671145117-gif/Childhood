import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.env.PLANE_BROWSER || 'chromium'
const cacheDir = await mkdtemp(join(tmpdir(), 'connection-'))
const app = await createServer({
  mode: 'test',
  envDir: false,
  logLevel: 'silent',
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
})

// Exercise the real public reader with local demo prints, without connecting
// the test server to a remote archive or using the browser's demo database.
async function screening(p, root, issues) {
  const api = root + 'archive'
  const date = '2024-01-12'
  const published = { visibility: 'public', publishedAt: date + 'T00:00:00Z' }
  const albums = [{ ...published, id: date, date }]
  const all = ['h1', 'h2', 'h3'].map((name) => ({
    ...published,
    id: 'mock-' + name,
    title: '样片-' + name,
    albumId: date,
    takenAt: date,
    width: 1672,
    height: 941,
    photographerType: 'teacher',
    src: root + 'photos/' + name + '.webp',
    thumbSrc: root + 'photos/' + name + '-t.webp',
  }))
  let photos = all
  let hold
  await p.route(root + 'src/cloud/environment.ts*', (r) =>
    r.fulfill({
      contentType: 'text/javascript',
      body: "export const cloud={url:location.origin,key:'sb_publishable_offline_fixture',archive:location.origin+'/archive'}",
    }),
  )
  await p.route(root + 'rest/v1/rpc/childhood_public_*', (r) => r.fulfill({ body: 'null' }))
  await p.route(api, async (r) => {
    const snapshot = photos
    if (hold) await hold.promise
    if (!snapshot) return r.abort()
    return r.fulfill({ json: { albums, photos: snapshot, children: [] } })
  })
  const get = (s) => p.locator(s)
  const pick = (n) => get('.contact-line button[title="样片-h' + n + '"]').click()
  const check = async (titles) => {
    await get('.screen-print[aria-busy="false"][aria-label$="' + titles.at(-1) + '"]').waitFor()
    await get('.card-mount[aria-current]').waitFor()
    const order = await get('.card-mount').evaluateAll((items) =>
      items.map((el) => el.getAttribute('aria-label').split('，').pop()),
    )
    assert.deepEqual(order, titles)
    assert.equal(await get('.card-mount[aria-current]').getAttribute('data-slide'), String(titles.length - 1))
    assert.equal(await get('.projection-link').innerText(), String(titles.length))
  }
  const hidden = async (waiting = false) => {
    if (waiting) await get('.opening-wait').waitFor()
    else await get('.unavailable').getByText('暂时无法读取公开摄影档案', { exact: false }).waitFor()
    assert.equal(
      await get('.screening, .projection-link, .pv, .viewer-wait, img[src*="/photos/"]').count(),
      0,
    )
    assert.equal(await p.evaluate(() => !!history.state?.light), false)
  }
  const signal = (name) => p.evaluate((name) => window.dispatchEvent(new Event(name)), name)
  const retry = get('.unavailable button')
  await p.goto(root + '?connected#/find/pick', { waitUntil: 'domcontentloaded' })
  for (const n of [3, 1, 2]) await pick(n)
  // A broken route chunk deserves an in-place retry. Refreshing the page
  // would lose a whole roll of hand-picked photos.
  issues.add('Screening.tsx')
  await get('.pick-strip a').click()
  await retry.waitFor()
  assert.equal(await get('.projection-link').innerText(), '3')
  issues.delete('Screening.tsx')
  await retry.click()
  await get('.card-mount[data-slide="1"]').click()
  await p.getByRole('button', { name: '整理', exact: true }).click()
  await p.getByRole('button', { name: '后移', exact: true }).click()
  await p.getByRole('button', { name: '完成', exact: true }).click()
  const order = ['样片-h3', '样片-h2', '样片-h1']
  await check(order)
  await get('.screen-print').click()
  await get('.pv[open]').waitFor()

  // On return to the tab, a failed refresh closes the old viewer. Even a
  // pending manual retry cannot bring the previous photographs back.
  photos = undefined
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await hidden()
  photos = all
  hold = Promise.withResolvers()
  try {
    await Promise.all([p.waitForRequest(api), retry.click()])
    await hidden()
  } finally {
    hold.resolve()
  }
  await check(order)

  // The studio defers a refresh until Back. Its waiting state has no
  // warning, but must still hide the header count until the read succeeds.
  await p.evaluate(() => (location.hash = '#/admin'))
  await get('.adm-login button:enabled').waitFor()
  await signal('online')
  hold = Promise.withResolvers()
  try {
    await Promise.all([p.waitForRequest(api), p.goBack()])
    await hidden(true)
  } finally {
    hold.resolve()
  }
  await check(order)

  // A late empty response from before the disconnect cannot erase the edit.
  photos = []
  hold = Promise.withResolvers()
  try {
    await Promise.all([p.waitForRequest(api), signal('online')])
    await signal('offline')
    await hidden()
    const late = p.waitForResponse(api)
    hold.resolve()
    await (await late).finished()
    await hidden()
  } finally {
    hold.resolve()
  }
  photos = [{ ...all[0], title: '新标题' }, all[1], { ...all[2], revokedAt: published.publishedAt }]
  await signal('online')
  await check(['样片-h2', '新标题'])
  assert.equal(await get('img[src*="/photos/h3"]').count(), 0)

  // A confirmed empty catalogue clears the edit for good, as does a full reload.
  photos = []
  await signal('online')
  await get('.screen-empty').waitFor()
  photos = all
  await signal('online')
  await p.evaluate(() => (location.hash = '#/find/pick'))
  await get('.contact-line button').first().waitFor()
  assert.equal(await get('.pick-count b').innerText(), '0')
  await pick(1)
  assert.equal(await get('.pick-count b').innerText(), '1')
  await p.reload({ waitUntil: 'domcontentloaded' })
  await get('.contact-line button').first().waitFor()
  assert.equal(await get('.pick-count b').innerText(), '0')
  assert.equal(await get('.projection-link').count(), 0)
}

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
    const initial = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }
    const p = await browser.newPage({
      viewport: initial,
      hasTouch: phone,
      isMobile: phone && engine !== 'firefox',
      locale: 'zh-CN',
      reducedMotion: phone ? 'reduce' : 'no-preference',
      serviceWorkers: 'block',
    })
    p.setDefaultTimeout(11000)
    const errors = []
    const issues = new Set()
    let waiting = true
    const release = Promise.withResolvers()
    let attempts = 0

    p.on('pageerror', (e) => errors.push(e.message))
    await p.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }))
    await p.route('**/*', async (r) => {
      const url = r.request().url()
      if (!url.startsWith(root)) {
        errors.push('External request')
        return r.abort()
      }
      const leaf = new URL(url).pathname.split('/').pop()
      if (leaf === 'Viewer.tsx') {
        attempts++
        if (waiting) await release.promise
      }
      if (issues.has(leaf)) return r.abort()
      return r.continue()
    })
    const get = (s) => p.locator(s)
    const enter = async (hash) => {
      await p.goto(root + '#/' + hash, { waitUntil: 'domcontentloaded' })
    }
    const back = get('.viewer-wait').getByRole('button', { name: '返回', exact: true })
    // Truncate the decorative bundle. The homepage and its five links survive.
    issues.add('DeskObjects.tsx')
    await enter('')
    await get('.indexes').scrollIntoViewIfNeeded()
    const paper = get('.desk-object .chapter-sketch')
    await paper.first().waitFor()
    assert.equal(await paper.count(), 5)
    assert.equal(await get('.hero').count(), 1)
    // A missing exhibition cannot trap the visitor on the error page.
    issues.add('LightHall.tsx')
    await get('.table-teacher').click()
    await get('.unavailable').waitFor()
    issues.delete('LightHall.tsx')
    await get('.unavailable button').click()
    await get('.hall-credit').waitFor()
    await p.goBack()
    await paper.first().waitFor()
    await enter('find')
    const first = get('.contact-line button').first()
    await first.waitFor()
    const id = await first.locator('img').getAttribute('data-print-source')
    // Cancel a pending request before the import returns. Its late resolution
    // must not reopen the viewer, change the address or muddy the next visit.
    const contacted = p.waitForRequest((r) => r.url().includes('/src/Viewer.tsx'))
    await first.click()
    await contacted
    await back.click()
    await get('.viewer-wait').waitFor({ state: 'detached' })
    assert.equal(await p.evaluate(() => !!history.state?.light), false)
    waiting = false
    const finished = p.waitForResponse((r) => r.url().includes('/src/Viewer.tsx'))
    release.resolve()
    await finished
    assert.equal(await get('.pv').count(), 0)
    await first.click()
    await get('.pv[open]').waitFor()
    await p.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    // A fresh load with a deleted viewer chunk can still show the public
    // image. Esc, Forward and Back agree. Failing both sizes is recoverable.
    issues.add('Viewer.tsx')
    await p.reload({ waitUntil: 'domcontentloaded' })
    await first.waitFor()
    await first.click()
    const image = get('.viewer-wait img')
    const detail = async (suffix) => {
      await p.waitForFunction((suffix) => {
        const img = document.querySelector('.viewer-wait img')
        return img?.naturalWidth > 0 && img.currentSrc.endsWith(suffix)
      }, suffix)
    }
    await detail('/' + id + '.webp')
    assert.equal(await image.getAttribute('alt'), await first.getAttribute('title'))
    assert.equal(attempts, 2)
    await p.keyboard.press('Escape')
    await get('dialog').first().waitFor({ state: 'hidden' })
    await p.goForward()
    await detail('/' + id + '.webp')
    await back.click()
    await back.waitFor({ state: 'detached' })
    issues.add(id + '.webp')
    await p.reload({ waitUntil: 'domcontentloaded' })
    await first.click()
    await detail('/' + id + '-t.webp')
    issues.delete('Viewer.tsx')
    issues.delete(id + '.webp')
    await p.getByRole('button', { name: '重试打开原幅' }).click()
    await get('.pv[open]').waitFor()
    assert.equal(await p.evaluate(() => !!history.state?.light), true)
    await p.goBack()
    await get('.pv').waitFor({ state: 'detached' })
    await first.waitFor()
    issues.add('Viewer.tsx')
    issues.add(id + '.webp')
    issues.add(id + '-t.webp')
    await p.reload({ waitUntil: 'domcontentloaded' })
    await first.click()
    await get('.viewer-wait').getByText('照片暂时没有载入').waitFor()
    await back.click()
    await get('.viewer-wait').waitFor({ state: 'detached' })
    await first.waitFor()
    assert.equal(await get('.unavailable').count(), 0)
    issues.clear()
    await screening(p, root, issues)
    assert.deepEqual(errors, [])
    await p.close()
    console.log('Late and missing chunks, preview and screening recovery passed', engine, initial.width)
  }
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
