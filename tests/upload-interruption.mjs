// Run with PLANE_BROWSER=chromium, firefox or webkit. Only generated in-memory
// pictures, a simulated session and loopback servers are used.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { createServer as createReceiver } from 'node:http'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'
const engine = process.env.PLANE_BROWSER || 'chromium'
const cacheDir = await mkdtemp(join(tmpdir(), 'upload-slip-'))
// WebKit may expose no POST data to a route spy for a Blob. Check bytes
// at a real HTTP receiver, exactly as the private service would see them.
const receiver = createReceiver()
await new Promise((r) => receiver.listen(0, '127.0.0.1', r))
const url = 'http://127.0.0.1:' + receiver.address().port
const cloud = {
  url,
  archive: url + '/functions/v1/archive',
  region: 'ap-northeast-2',
  key: 'sb_publishable_test_1234567890',
}
const server = await createServer({
  mode: 'test',
  envDir: false,
  define: { __CHILDHOOD_CLOUD__: JSON.stringify(cloud) },
  cacheDir,
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
})
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'private, no-store',
  'Access-Control-Expose-Headers': 'X-Childhood-Media, Retry-After',
}
let browser
async function exercise(w, h) {
  const base = server.resolvedUrls.local[0]
  const mobile = w < 500
  const p = await browser.newPage({
    viewport: { width: w, height: h },
    hasTouch: mobile,
    isMobile: mobile && engine !== 'firefox',
    locale: 'zh-CN',
    serviceWorkers: 'block',
    reducedMotion: w === 320 ? 'reduce' : 'no-preference',
  })
  const errors = [],
    claims = [],
    saved = [],
    calls = [],
    files = new Map()
  const held = Promise.withResolvers(),
    released = Promise.withResolvers()
  let problem = 'interrupted',
    receipts = 0
  const count = (key, file) => calls.filter((row) => row[0] === key && row[1] === file).length
  p.setDefaultTimeout(16000)
  p.on('pageerror', (e) => errors.push(e.name + ': ' + e.message.slice(0, 100)))
  await p.addInitScript(
    ({ host, metered }) => {
      Object.defineProperty(navigator, 'connection', { value: { saveData: metered }, configurable: true })
      sessionStorage.setItem(
        'childhood-studio-v2:' + host,
        JSON.stringify({
          access_token: 'mock-admin',
          refresh_token: 'mock-refresh',
          expires_at: Date.now() / 1000 + 3600,
          user: { id: 'mock' },
        }),
      )
    },
    { host: new URL(url).host, metered: w === 320 },
  )
  const toolkit = Promise.withResolvers()
  await p.route('**/*', async (route) => {
    const link = route.request().url()
    if (link.startsWith(base) && new URL(link).pathname.endsWith('/CloudMove.tsx')) await toolkit.promise
    if (link.startsWith(base) || link.startsWith('blob:' + base) || new URL(link).origin === url)
      return route.continue()
    errors.push('unexpected origin')
    return route.abort()
  })
  const serve = async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, url)
    const method = req.method
    const alternate = searchParams.get('forceFunctionRegion')
    if (method === 'OPTIONS') {
      return res
        .writeHead(204, {
          ...headers,
          'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || 'content-type',
          'Access-Control-Allow-Methods': 'PUT, POST, GET, OPTIONS',
        })
        .end()
    }
    const chunks = []
    for await (const part of req) chunks.push(part)
    const body = Buffer.concat(chunks)
    const reply = (data) =>
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json' }).end(JSON.stringify(data))
    const fail = (hint = '') =>
      res.writeHead(502, { ...headers, 'X-Childhood-Media': hint }).end('NOT_FOR_THE_BROWSER')
    if (pathname === '/functions/v1/archive') return reply({ albums: [], children: [], photos: [] })
    if (pathname.startsWith('/rest/v1/rpc/childhood_public_')) return reply(null)
    if (req.headers.authorization !== 'Bearer mock-admin') errors.push('session missing')
    if (pathname === '/rest/v1/rpc/cms_is_admin') return reply(true)
    if (pathname === '/rest/v1/rpc/childhood_site_read')
      return reply({ version: 'one', draft: null, published: false, pending: false, storage: 'oss' })
    if (pathname === '/rest/v1/cms_items' && method === 'GET') return reply([])
    if (pathname.endsWith('/cms_claim_photo_import')) {
      if (problem === 'claim') return fail()
      const hash = JSON.parse(body.toString()).p_checksum
      if (!claims.includes(hash)) claims.push(hash)
      const key = 'print-' + (claims.indexOf(hash) + 1)
      const prior = saved.find((row) => row.checksum === hash)
      if (prior)
        return reply({
          match: {
            item: { ...prior, consented: false, status: 'draft' },
            state: 'draft',
            media_ready: true,
            matched_live: false,
            has_publication_history: false,
          },
        })
      if (!files.has(key)) files.set(key, new Map())
      return reply({ media_key: key })
    }
    if (pathname.endsWith('/cms_photo_match')) {
      const hash = JSON.parse(body.toString()).p_checksum
      const prior = saved.find((row) => row.checksum === hash)
      return reply(
        prior
          ? {
              item: { ...prior, consented: false, status: 'draft' },
              state: 'draft',
              media_ready: true,
              matched_live: false,
              has_publication_history: false,
            }
          : null,
      )
    }
    if (pathname.endsWith('/cms_save_items')) {
      const items = JSON.parse(body.toString()).p_items
      const photo = items.at(-1)
      if (items.length !== 1 || photo.kind !== 'photo' || photo.data.visibility !== 'private')
        errors.push('wrong draft')
      if (files.get(photo.media_key)?.size !== 5) errors.push('premature draft')
      saved.push(photo)
      if (problem === 'lost-save') return fail()
      return reply(1)
    }
    const list = pathname.match(/^\/functions\/v1\/childhood-media\/list\/(print-\d+)$/)
    if (list && method === 'GET') {
      receipts++
      return reply([...files.get(list[1]).keys()])
    }
    const object = pathname.match(
      /^\/functions\/v1\/childhood-media\/object\/cms-media\/(print-\d+)\/(\w+)\.webp$/,
    )
    if (object && method === 'PUT') {
      const [, id, name] = object
      if (!body || body.subarray(8, 12).toString() !== 'WEBP') errors.push('not a WebP')
      calls.push([id, name, alternate])
      const archive = files.get(id)
      const dropped = id === 'print-1' && name === 'display' && count(id, name) === 1
      if (problem === 'interrupted' && id === 'print-2' && name === 'thumb') return fail()
      if (problem === 'busy' && id === 'print-2' && name === 'thumb') {
        held.resolve()
        await released.promise
      }
      if (problem === 'denied') return fail('write-denied')
      if (problem === 'transient' && name === 'medium' && count(id, name) === 1) return fail()
      if (archive.has(name + '.webp')) errors.push('re-sending verified bytes')
      archive.set(name + '.webp', body)
      if (dropped) return fail()
      return reply({ verified: true })
    }
    errors.push(method + ' unexpected test route ' + pathname)
    return res.writeHead(404, headers).end()
  }
  receiver.on('request', serve)
  const button = (name) => p.getByRole('button', { name, exact: typeof name === 'string' })
  const dialog = p.getByRole('dialog', { name: '批量上传' })
  const report = dialog.locator('.adm-report')
  const rows = dialog.locator('.adm-file')
  const capture = async (stage) => {
    assert(
      await dialog.evaluate(
        (d) =>
          d.scrollWidth <= d.clientWidth + 1 &&
          d.querySelector('footer').getBoundingClientRect().bottom <= innerHeight + 1,
      ),
    )
    if (process.env.UPLOAD_CAPTURE)
      await p.screenshot({
        path: join(process.env.UPLOAD_CAPTURE, 'upload-' + engine + '-' + w + '-' + stage + '.png'),
      })
  }
  const add = async (offset, length) => {
    await button('批量上传').click()
    const pictures = await p.evaluate(
      ({ length, offset }) => {
        const c = document.createElement('canvas')
        c.width = 782
        c.height = 536
        const ctx = c.getContext('2d')
        return Array.from({ length }, (_, i) => {
          const n = offset + i
          ctx.fillStyle = ['#94bab0', '#ecb489', '#9ca7c7', '#b9c694', '#b1cacd', '#f5cf8e'][n % 6]
          ctx.fillRect(0, 0, c.width, c.height)
          ctx.fillStyle = '#fffaed'
          ctx.beginPath()
          ctx.arc(244 + 30 * n, 243, 136, 0, Math.PI * 2)
          ctx.fill()
          return c.toDataURL('image/jpeg').split(',')[1]
        })
      },
      { length, offset },
    )
    await dialog.locator('input[type=file]').setInputFiles(
      pictures.map((val, i) => ({
        name: '演示相片-' + (offset + i + 1) + '.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from(val, 'base64'),
      })),
    )
    await rows.nth(length - 1).waitFor()
    const fill = p.getByLabel(/为缺日期的/)
    await fill.fill('2026-12-24')
    assert.equal(await rows.count(), length)
  }

  try {
    await p.goto(base + '#/admin', { waitUntil: 'domcontentloaded' })
    // The optional migration module used to push Upload away from the
    // pointer when it arrived late. Hold it across the pointer press.
    const picker = button('批量上传')
    await picker.waitFor()
    const beforeLoad = await picker.boundingBox()
    assert.equal(await button('迁移照片存储').isDisabled(), true)
    await p.mouse.move(beforeLoad.x + beforeLoad.width / 2, beforeLoad.y + beforeLoad.height / 2)
    await p.mouse.down()
    toolkit.resolve()
    await p.waitForSelector('.adm-move-open:enabled')
    const afterLoad = await picker.boundingBox()
    assert(Math.abs(beforeLoad.y - afterLoad.y) < 1)
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    if (process.env.UPLOAD_CAPTURE)
      await p.screenshot({
        path: join(process.env.UPLOAD_CAPTURE, 'upload-' + engine + '-' + w + '-bar.png'),
      })
    await p.mouse.up()
    await dialog.waitFor()
    await button('取消').click()
    await add(0, 4)
    await rows.nth(1).locator('input[type=text],input:not([type])').fill('雨后的院子')
    await button(/保存为私密草稿/).click()
    await report.waitFor()
    assert.match(await report.innerText(), /已保存 1 张.*失败 1 张.*未开始 2 张/s)
    assert.match(await report.innerText(), /缩略图.*HTTP 502/)
    assert.equal(await rows.count(), 3)
    assert.deepEqual(
      saved.map((x) => x.data.title),
      ['2026-12-24 · 01'],
    )
    assert.equal(count('print-1', 'display'), 1)
    assert.equal(count('print-2', 'thumb'), w === 320 ? 1 : 2)
    if (w !== 320) assert.equal(calls.at(-1)[2], 'ap-northeast-2')
    assert.equal(files.get('print-2').size, 2)
    assert.equal(claims.length, 2)
    assert.equal(await rows.first().locator('input:not([type])').inputValue(), '雨后的院子')
    assert.equal(await rows.last().locator('input:not([type])').inputValue(), '2026-12-24 · 04')
    assert(!(await p.getByText('NOT_FOR_THE_BROWSER').count()))
    await capture('halt')
    problem = 'busy'
    await button(/继续上传/).click()
    await dialog
      .locator('.adm-transfer')
      .getByText(/保存缩略图/)
      .waitFor()
    await held.promise
    await button('暂停队列').click()
    await dialog.getByText(/本张结束后暂停/).waitFor()
    await capture('wait')
    released.resolve()
    await report.waitFor()
    assert.match(await report.innerText(), /未开始 2 张/)
    assert.match(await report.innerText(), /已按你的选择暂停/)
    assert.equal(count('print-2', 'display'), 1)
    assert.equal(count('print-2', 'medium'), 1)
    assert.equal(saved[1].data.title, '雨后的院子')
    assert.equal(claims.length, 2)
    assert.equal(await rows.count(), 2)
    await capture('pause')
    problem = 'healthy'
    await button(/继续上传/).click()
    await dialog.waitFor({ state: 'detached' })
    assert.deepEqual(
      saved.map((x) => x.data.title),
      ['2026-12-24 · 01', '雨后的院子', '2026-12-24 · 03', '2026-12-24 · 04'],
    )
    assert(saved.every((x) => x.data.takenAt === '2026-12-24'))
    console.log(engine, w, 'lost receipt, partial retry, pause, order and titles passed')
    problem = 'denied'
    await add(4, 1)
    const before = receipts
    await button(/保存为私密草稿/).click()
    await report.waitFor()
    assert.match(await report.innerText(), /拒绝写入/)
    assert.equal(count('print-5', 'display'), 1)
    assert.equal(receipts, before + 1)
    assert.equal(saved.length, 4)
    problem = 'transient'
    await button(/重试失败项/).click()
    if (w === 320) {
      await dialog
        .getByText(/中图 .*HTTP 502/)
        .first()
        .waitFor()
      assert.equal(count('print-5', 'medium'), 1)
      await button(/重试失败项/).click()
    }
    await dialog.waitFor({ state: 'detached' })
    assert.equal(saved.length, 5)
    assert.equal(count('print-5', 'medium'), 2)
    assert.equal(count('print-5', 'display'), 2)
    // Simulate closing the upload window and picking the exact same
    // originals again. A new local id must not result in any new PUTs.
    const priorWrites = calls.length
    await p.reload()
    await add(0, 4)
    await button(/保存为私密草稿/).click()
    await report.waitFor()
    assert.match(await report.innerText(), /重复 4 张/)
    assert.equal(await rows.count(), 0)
    assert.equal(calls.length, priorWrites)
    assert.equal(saved.length, 5)
    assert.equal(saved[1].data.title, '雨后的院子')
    await button('完成').click()
    // Replay a real mixed selection. Duplicates are free to skip, then
    // stop on the first saved new photograph with all original titles.
    await add(3, 4)
    problem = 'claim'
    await button(/保存为私密草稿/).click()
    await report.waitFor()
    assert.match(await report.innerText(), /失败 1 张.*未开始 3 张.*查重.*HTTP 502/s)
    assert.equal(calls.length, priorWrites)
    let guarded = false
    p.once('dialog', async (d) => {
      guarded = d.type() === 'confirm' && d.message().includes('重新选择文件')
      await d.dismiss()
    })
    await dialog.getByRole('button', { name: '关闭', exact: true }).click()
    assert(guarded)
    assert.equal(await rows.count(), 4)
    problem = 'healthy'
    await dialog.getByLabel(/先传一张新照片/).check()
    await button('先传一张').click()
    await dialog.getByText(/已按你的选择暂停/).waitFor()
    assert.match(await report.innerText(), /已保存 1 张.*重复 2 张.*未开始 1 张/s)
    assert.equal(await rows.count(), 1)
    assert.equal(calls.length, priorWrites + 5)
    assert.equal(saved[5].data.title, '2026-12-24 · 03')
    problem = 'lost-save'
    await button(/继续上传/).click()
    await dialog.waitFor({ state: 'detached' })
    assert.equal(saved[6].data.title, '2026-12-24 · 04')
    assert.equal(saved.length, 7)
    assert.equal(calls.length, priorWrites + 10)
    assert.deepEqual(errors, [])
    console.log(engine, w, 'denied, no duplicate uploads, metering and recovery passed')
  } catch (e) {
    console.log('errors', errors.slice(0, 3), 'activity', calls.slice(-3))
    if (process.env.UPLOAD_CAPTURE)
      await p.screenshot({ path: join(process.env.UPLOAD_CAPTURE, 'fault-' + engine + '-' + w + '.png') })
    throw e
  } finally {
    toolkit.resolve()
    released.resolve()
    await p.close()
    receiver.off('request', serve)
  }
}
try {
  await server.listen()
  browser = await { chromium, firefox, webkit }[engine].launch({
    executablePath:
      engine === 'chromium'
        ? process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
        : undefined,
  })
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
    [320, 568],
  ])
    await exercise(w, h)
} finally {
  await browser?.close()
  receiver.close()
  await server.close()
  await rm(cacheDir, { recursive: true, force: true })
}
