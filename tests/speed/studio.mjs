// node tests/speed/studio.mjs. Private previews and authentication stay inside this test.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const cacheDir = await mkdtemp(join(tmpdir(), 'studio-speed-'))
const url = 'https://studio.example.invalid'
const cloud = { url, key: 'sb_publishable_test_1234567890', archive: url + '/functions/v1/archive' }
const app = await createServer({
  mode: 'test',
  envDir: false,
  define: { __CHILDHOOD_CLOUD__: JSON.stringify(cloud) },
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
})
const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'private, no-store' }
const sample = await readFile('public/photos/h1-t.webp')
const version = '2026-06-11T08:20:01.123456Z'
const rows = Array.from({ length: 1204 }, (_, i) => ({
  id: 'sample-' + i,
  kind: 'photo',
  status: 'draft',
  consented: false,
  media_key: 'sample-' + i,
  updated_at: version,
  deleted_at: i >= 1200 ? version : null,
  data: {
    title: '样片 ' + i,
    takenAt: '2026-06-11',
    story: i === 1111 ? 'SOLO' : i === 1112 ? 'RETRY' : '测试',
    width: 768,
    height: 512,
    photographerType: i % 2 ? 'teacher' : 'child',
  },
}))

async function exercise(width, height) {
  const mobile = width === 390
  const home = app.resolvedUrls.local[0]
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
    reducedMotion: mobile ? 'reduce' : 'no-preference',
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(15000)
  const images = [],
    errors = []
  let parser = 0
  let admin = true
  const count = (n) => images.filter(([id, kind]) => id === n && kind === 'thumb').length
  const release = Promise.withResolvers()
  const held = Promise.withResolvers()
  const holdReader = Promise.withResolvers()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript((host) => {
    sessionStorage.setItem(
      'childhood-studio-v2:' + host,
      JSON.stringify({
        access_token: 'mock-admin',
        refresh_token: 'mock-refresh',
        expires_at: Date.now() / 1000 + 3600,
        user: { id: 'mock' },
      }),
    )
    window.live = new Set()
    window.uploads = []
    const create = URL.createObjectURL,
      revoke = URL.revokeObjectURL
    URL.createObjectURL = (data) => {
      const u = create(data)
      window.live.add(u)
      if (data instanceof File) window.uploads.push(u)
      return u
    }
    URL.revokeObjectURL = (u) => {
      window.live.delete(u)
      revoke(u)
    }
  }, new URL(url).host)
  await page.route('**/*', async (route) => {
    const req = route.request()
    const { origin, pathname, searchParams } = new URL(req.url())
    if (req.url().startsWith(home)) {
      if (pathname.includes('exifr')) {
        parser++
        if (parser === 2) await holdReader.promise
        if (parser === 3) return route.abort()
      }
      return route.continue()
    }
    if (origin === url) {
      const reply = (json) => route.fulfill({ json, headers })
      if (req.url() === cloud.archive) return reply({ albums: [], photos: [], children: [] })
      if (pathname.startsWith('/rest/v1/rpc/childhood_public_')) return reply(null)
      if (req.headers().authorization !== 'Bearer mock-admin') errors.push('request without admin session')
      if (pathname === '/auth/v1/logout' && req.method() === 'POST')
        return route.fulfill({ status: 204, headers })
      if (pathname === '/rest/v1/rpc/cms_is_admin') return reply(admin)
      if (pathname === '/rest/v1/rpc/childhood_site_read')
        return reply({
          version,
          draft: { covers: ['sample-0', 'sample-1'], intro: '', letter: '' },
          published: false,
          pending: false,
          storage: mobile ? 'oss' : 'supabase',
        })
      if (pathname === '/rest/v1/cms_items' && req.method() === 'GET') {
        const n = Number(searchParams.get('offset'))
        return reply(rows.slice(n, n + 500))
      }
      const media = /\/cms-media\/sample-(\d+)\/(thumb|display)\.webp$/.exec(pathname)
      if (media && req.method() === 'GET') {
        const n = Number(media[1])
        images.push([n, media[2]])
        if (n === 1111) await release.promise
        if (n === 1201) await held.promise
        if (n === 1112 && count(n) === 1)
          return route.fulfill({ status: 403, json: { message: 'forbidden' }, headers })
        return route.fulfill({ body: sample, contentType: 'image/webp', headers })
      }
    }
    errors.push(req.method() + ' ' + pathname)
    return route.abort()
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const grid = page.locator('.adm-shell .adm-grid')
  const dialog = page.getByRole('dialog')
  const close = () => dialog.getByRole('button', { name: '关闭', exact: true }).click()
  const loaded = (locator) =>
    locator
      .locator('img[src]')
      .first()
      .evaluate(async (img) => {
        await img.decode()
        return img.src
      })
  const released = (url) => page.waitForFunction((u) => !window.live.has(u), url)
  const search = page.getByLabel('搜索照片')
  const sampleAt = (n) => grid.locator('.adm-item').nth(n)
  try {
    await page.goto(home + '#/admin')
    const first = await Promise.all([0, 1, 2].map((i) => loaded(sampleAt(i))))
    assert.equal(await grid.locator('.adm-item').count(), 30)
    assert(images.length < 30 && images.every(([n, kind]) => n < 30 && kind === 'thumb'))
    assert.equal(parser, 0)
    const initial = images.length
    const returnFromHistory = () =>
      page.evaluate(() => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
        const hidden = document.querySelector('.adm-grid').getClientRects().length === 0
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
        return hidden
      })
    assert(await returnFromHistory())
    await grid.waitFor()
    assert.equal(await loaded(sampleAt(0)), first[0])
    assert.equal(count(0), 1)

    await button('封面与文案').click()
    assert.equal(await loaded(dialog.locator('.adm-covers > div').first()), first[0])
    // Rehearse private covers with the same two authenticated thumbnail
    // subscriptions even though both formats are visible at once.
    await button('封面试映').click()
    const trial = page.locator('.cover-trial')
    async function proof(index) {
      await trial.locator('.trial-stage[aria-busy="false"]').waitFor()
      assert.equal(await trial.locator('.trial-bar strong').textContent(), '样片 ' + index)
      assert.equal(await trial.locator('.trial-bar small').textContent(), '私密草稿')
      const urls = await trial
        .locator('.trial-pair[data-show] img')
        .evaluateAll((list) => list.map((img) => img.src))
      assert.deepEqual(urls, [first[index], first[index]])
      const event = await page.evaluate(() => JSON.stringify([history.state, location.href]))
      assert.doesNotMatch(event, /sample-|blob:|样片/)
    }
    await proof(0)
    await button('下一张封面').click()
    await proof(1)
    await button('手机').click()
    await proof(1)
    await button('设为首张').click()
    await trial.waitFor({ state: 'detached' })
    const front = dialog.locator('.adm-covers > div').first()
    assert.equal(await loaded(front), first[1])
    await button('撤销').click()
    assert.equal(await loaded(front), first[0])
    assert(images.every(([, kind]) => kind === 'thumb'))
    await button('添加封面').click()
    assert.equal(await loaded(dialog.locator('.adm-item').first()), first[2])
    await button('选择 样片 2').click()
    await dialog.locator('.adm-covers img').nth(2).scrollIntoViewIfNeeded()
    assert.equal(await loaded(dialog.locator('.adm-covers > div').nth(2)), first[2])
    assert.deepEqual([0, 1, 2].map(count), [1, 1, 1])
    await close()
    await button('编辑 样片 0').click()
    const full = await loaded(dialog)
    assert.notEqual(full, first[0])
    assert.deepEqual(
      images.filter(([, kind]) => kind === 'display'),
      [[0, 'display']],
    )
    await close()
    await released(full)
    assert.equal(await loaded(grid), first[0])
    await button('下一页').first().click()
    await button('编辑 样片 30').waitFor()
    await loaded(sampleAt(0))
    await released(first[0])
    assert(images.every(([n]) => n < 60))

    // Start a second view while the private download is still in flight.
    const pending = page.waitForRequest((r) => r.url().includes('sample-1111/thumb.webp'))
    await search.fill('sol')
    await pending
    await search.fill('solo')
    await page.getByLabel('选中 样片 1111').check()
    await button('移入回收站').click()
    await dialog.locator('img').waitFor()
    release.resolve()
    const shared = await loaded(dialog)
    await close()
    assert.equal(await loaded(grid), shared)
    assert.equal(count(1111), 1)

    // A failed read must not disable a later authorized attempt.
    await search.fill('retry')
    await released(shared)
    await grid.locator('img[alt="预览读取失败"]').waitFor()
    await page.getByLabel('选中 样片 1112').check()
    await button('移入回收站').click()
    const retry = await loaded(dialog)
    assert.equal(count(1112), 2)
    await close()
    await released(retry)

    // Keep a second thumbnail pending until the user leaves the authorized studio.
    const stalled = (req) => req.url().includes('sample-1201/thumb.webp')
    const waiting = page.waitForRequest(stalled)
    await page.getByRole('button', { name: /^回收站/ }).click()
    await waiting
    const deleted = await loaded(sampleAt(0))
    await button('恢复 样片 1200').click()
    assert.equal(await loaded(dialog), deleted)
    assert.equal(count(1200), 1)
    await close()

    assert.equal(parser, 0)
    await button('批量上传').click()
    // Synthetic JPEG with a local EXIF DateTimeOriginal just after midnight.
    const jpeg = Buffer.from(
      await page.evaluate(() => document.createElement('canvas').toDataURL('image/jpeg').split(',')[1]),
      'base64',
    )
    const buffer = Buffer.concat([
      Buffer.from(
        'ffd8ffe1004845786966000049492a0008000000010069870400010000001a00000000000000010003900200140000002c00000000000000',
        'hex',
      ),
      Buffer.from('2026:04:05 00:01:02\0'),
      jpeg.subarray(2),
    ])
    const camera = { name: 'camera.jpg', mimeType: 'image/jpeg', buffer }
    const input = dialog.locator('input[type=file]')
    await input.setInputFiles(camera)
    assert.equal(await dialog.locator('.adm-file input[type=date]').inputValue(), '2026-04-05')
    assert.equal(parser, 1)
    await close()

    const canceled = page.waitForEvent('requestfailed', { predicate: stalled })
    if (mobile) {
      await button('退出登录').click()
    } else {
      admin = false
      assert(await returnFromHistory())
    }
    await button('登录').waitFor()
    held.resolve()
    await canceled
    await page.waitForFunction(() => window.live.size === 0)

    // Cold reload with the EXIF chunk held back. Leaving the studio must not
    // keep the current file URL alive or let a later chunk process the queue.
    admin = true
    await page.reload()
    await button('批量上传').click()
    const waitingForReader = page.waitForRequest((r) => r.url().includes('exifr'))
    await input.setInputFiles([camera, { ...camera, name: 'second.jpg' }])
    const reader = await waitingForReader
    await page.waitForFunction(() => window.uploads.length === 1 && !window.live.has(window.uploads[0]))
    if (mobile) {
      admin = false
      await page.evaluate(async () => {
        const { refreshAdmin } = await import('/src/store.ts')
        await refreshAdmin().catch(() => {})
      })
      await button('登录').waitFor()
    } else {
      await page.evaluate(() => {
        location.hash = '#/find'
      })
      await dialog.waitFor({ state: 'detached' })
    }
    await page.waitForFunction(() => window.live.size === 0)
    holdReader.resolve()
    await page.evaluate(async (url) => {
      await import(url)
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }, reader.url())
    assert.deepEqual(await page.evaluate(() => [window.uploads.length, window.live.size]), [1, 0])

    if (mobile) {
      // A failed reader still permits manual correction. Do not invent a date.
      admin = true
      await page.reload()
      await button('批量上传').click()
      await input.setInputFiles([camera, { ...camera, name: 'invalid.jpg', buffer: Buffer.from('invalid') }])
      await dialog.getByRole('alert').filter({ hasText: 'invalid.jpg' }).waitFor()
      const date = dialog.locator('.adm-file input[type=date]')
      assert.equal(await date.inputValue(), '')
      const fallback = dialog.getByLabel('为缺日期的 1 张指定日期')
      assert(await fallback.evaluate((el) => el.validity.valueMissing))
      await fallback.fill('2026-04-05')
      assert.equal(await date.inputValue(), '2026-04-05')
      const preview = await loaded(dialog)
      await close()
      await released(preview)
    }
    assert.deepEqual(errors, [])
    console.log(width, '首屏缩略图', initial, '封面、并发预览、回收站及私密资源释放检查通过')
  } finally {
    release.resolve()
    held.resolve()
    holdReader.resolve()
    await page.close()
  }
}

let browser
try {
  await app.listen()
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  await exercise(1440, 900)
  await exercise(390, 844)
} finally {
  await browser?.close()
  await app.close()
  await rm(cacheDir, { recursive: true, force: true })
}
