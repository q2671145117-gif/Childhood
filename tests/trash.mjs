// node tests/trash.mjs [--screenshots]
// Exercise the studio against an in-memory archive. Only Vite receives network requests.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const url = 'https://trash.example.invalid'
const cloud = { url, key: 'sb_publishable_test_1234567890', archive: url + '/functions/v1/archive' }
const server = await createServer({
  mode: 'test',
  define: { __CHILDHOOD_CLOUD__: JSON.stringify(cloud) },
  cacheDir: 'node_modules/.vite-trash',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
})
const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }
const version = '2026-06-01T10:23:00.123456Z'
const newer = '2026-06-01T10:24:00.123457Z'
const titles = ['纸飞机', '一朵云', '彩色的笔', '风吹过']
const ids = ['trash-a', 'trash-b', 'trash-c', 'keep']
const target = (id, expected_updated_at = version) => ({ id, expected_updated_at })
const stamp = (id, round) => round.toString(16).padStart(63, '0') + id.at(-1)

async function exercise(browser, width, height) {
  const app = server.resolvedUrls.local[0]
  const mobile = width === 390
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(10000)
  const errors = [],
    previews = [],
    checks = [],
    writes = []
  let failure = 'rpc'
  let reads = 0
  let rows = ids.map((id, i) => ({
    id,
    kind: 'photo',
    status: 'draft',
    consented: false,
    media_key: 'sample-' + i,
    updated_at: version,
    deleted_at: id === 'keep' ? null : version,
    data: {
      title: titles[i],
      takenAt: '2026-06-01',
      width: 768,
      height: 512,
      photographerType: 'teacher',
    },
  }))
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript((host) => {
    sessionStorage.setItem(
      'childhood-studio-v2:' + host,
      JSON.stringify({
        access_token: 'mock-admin',
        refresh_token: 'mock-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: 'mock' },
      }),
    )
  }, new URL(url).host)
  await page.route('**/*', (route) => {
    const req = route.request()
    if (req.url().startsWith(app)) return route.continue()
    const { origin, pathname } = new URL(req.url())
    const reply = (json, status = 200) => route.fulfill({ json, status, headers })
    if (origin === url) {
      if (req.url() === cloud.archive) return reply({ albums: [], photos: [], children: [] })
      if (pathname === '/rest/v1/rpc/childhood_public_film') return reply(null)
      if (pathname === '/rest/v1/rpc/childhood_public_settings') return reply(null)
      if (req.headers().authorization !== 'Bearer mock-admin') errors.push('缺少管理员会话')
      if (pathname === '/rest/v1/rpc/cms_is_admin') return reply(true)
      if (pathname === '/rest/v1/rpc/childhood_site_read')
        return reply({ version, draft: null, published: false, pending: false })
      if (pathname === '/rest/v1/cms_items' && req.method() === 'GET') {
        reads++
        return reply(rows)
      }
      const media = /\/cms-media\/sample-([0-3])\/(thumb|display)\.webp$/.exec(pathname)
      if (media && req.method() === 'GET') {
        const name = ['h1', 'p6', 'k8', 'k5'][media[1]]
        return route.fulfill({
          path: 'public/photos/' + name + '-t.webp',
          contentType: 'image/webp',
          headers,
        })
      }
      if (pathname === '/rest/v1/rpc/childhood_trash_preview' && req.method() === 'POST') {
        const body = req.postDataJSON()
        previews.push(body)
        if (failure === 'rpc') return reply({ code: 'PGRST202', message: 'Unavailable' }, 404)
        return reply(
          body.p_items.map(({ id }) => ({
            id,
            stamp: failure === 'invalid' ? 'invalid' : stamp(id, previews.length),
            files: 5,
            shared: id === 'trash-a' ? 1 : 0,
            pending: id === 'trash-b' && failure === null,
          })),
        )
      }
      if (pathname === '/functions/v1/childhood-trash' && req.method() === 'POST') {
        const body = req.postDataJSON()
        if (body.preview) {
          checks.push(body)
          return failure === 'edge' ? reply({ ready: false }, 503) : reply({ ready: true })
        }
        writes.push(body)
        if (failure === 'network') return route.abort('connectionreset')
        if (failure === 'conflict' && body.id === 'trash-b') {
          rows.find((row) => row.id === body.id).updated_at = newer
          return reply({ ok: false, error: 'conflict' }, 409)
        }
        rows = rows.filter((row) => row.id !== body.id)
        return reply({ ok: true, id: body.id })
      }
    }
    errors.push('未模拟的请求 ' + req.method() + ' ' + pathname)
    return route.abort()
  })

  const button = (name) => page.getByRole('button', { name, exact: true })
  const pick = (i) => page.getByRole('checkbox', { name: '选中 ' + titles[i] })
  const open = button('永久删除')
  const dialog = page.getByRole('dialog')
  const consent = dialog.getByRole('checkbox')
  const submit = dialog.getByRole('button', { name: /^永久删除 \d+ 张$/ })
  const cancel = dialog.getByRole('button', { name: '取消', exact: true })
  async function review(items) {
    const before = previews.length
    await open.click()
    await page.getByRole('dialog', { name: '永久删除 · ' + items.length + ' 张' }).waitFor()
    if (['rpc', 'invalid', 'edge'].includes(failure)) {
      await dialog.getByRole('alert').waitFor()
      assert(!(await submit.isVisible()) || (await submit.isDisabled()))
      await cancel.click()
    } else {
      await dialog.locator('input[type=checkbox]:enabled').waitFor()
      assert(!(await consent.isChecked()))
      assert(await submit.isDisabled())
    }
    assert.equal(previews.length, before + 1)
    assert.deepEqual(previews.at(-1), { p_items: items })
  }
  await page.goto(app + '#/admin')
  await pick(3).check()
  assert.equal(await open.count(), 0, '照片库中不可永久删除')
  await page.getByRole('button', { name: /^回收站/ }).click()
  await pick(0).check()
  const one = [target('trash-a')]
  await review(one)
  failure = 'invalid'
  await review(one)
  assert.deepEqual(checks, [], '删除清单无效时不可继续')
  failure = 'edge'
  await review(one)
  failure = null
  await review(one)
  assert.deepEqual(writes, [])
  assert.match(await dialog.innerText(), /5 个文件/)
  assert.match(await dialog.innerText(), /共用/)
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert(await submit.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight))
  if (process.argv.includes('--screenshots')) {
    await page.evaluate(() => document.fonts.ready)
    await dialog.locator('img[src]').evaluate((img) => img.decode())
    await page.screenshot({ path: '/tmp/trash-' + width + '.png', animations: 'disabled' })
  }
  // Implicit form submission must still check consent independently of the button.
  await dialog.locator('form').evaluate((form) => form.requestSubmit())
  await consent.check()
  assert(await submit.isEnabled())
  await dialog.locator('form').evaluate((form) => form.requestSubmit())
  await consent.press('Enter')
  assert(await submit.isEnabled(), 'only the final button can start the deletion')
  assert.deepEqual(writes, [])
  await cancel.click()
  assert.deepEqual(writes, [], '取消后不可删除')

  // First item succeeds, second changes in another session. Never submit the third.
  await page.getByRole('checkbox', { name: '全选本页' }).check()
  failure = 'conflict'
  await review(ids.slice(0, 3).map((id) => target(id)))
  const round = previews.length
  const before = reads
  await consent.check()
  await submit.click()
  await dialog.waitFor({ state: 'hidden' })
  await page.getByRole('alert').waitFor()
  assert.match(await page.getByRole('alert').innerText(), /1 \/ 3/)
  assert(reads > before, '批量操作出错后应刷新回收站')
  assert.deepEqual(
    writes,
    ['trash-a', 'trash-b'].map((id) => ({
      ...target(id),
      stamp: stamp(id, round),
      confirm: true,
    })),
  )
  assert.equal(await pick(0).count(), 0)
  assert(!(await pick(1).isChecked()))
  assert(!(await pick(2).isChecked()))

  // A retry needs the refreshed version, a new server stamp and new consent.
  failure = null
  await pick(1).check()
  await review([target('trash-b', newer)])
  assert.match(await dialog.innerText(), /上次未完成/)
  await consent.check()
  await submit.click()
  await dialog.waitFor({ state: 'hidden' })
  await pick(1).waitFor({ state: 'hidden' })
  assert.equal(writes.length, 3)
  assert.deepEqual(writes.at(-1), {
    ...target('trash-b', newer),
    stamp: stamp('trash-b', previews.length),
    confirm: true,
  })
  assert.deepEqual(
    rows.map((row) => row.id),
    ['trash-c', 'keep'],
  )
  // A lost reply must never lead to a second automatic request. Also cover
  // two activations in one event loop turn before React can disable the button.
  failure = 'network'
  await pick(2).check()
  await review([target('trash-c')])
  await consent.check()
  await submit.evaluate((button) => {
    button.click()
    button.click()
  })
  await dialog.waitFor({ state: 'hidden' })
  await page.getByRole('alert').waitFor()
  assert.match(await page.getByRole('alert').innerText(), /0 \/ 1/)
  assert.equal(writes.length, 4)
  assert.equal(writes.at(-1).id, 'trash-c')
  assert(!(await pick(2).isChecked()))
  assert.equal(checks.length, 5)
  for (const check of checks) assert.deepEqual(check, { preview: true })
  assert.deepEqual(errors, [])
  await page.close()
}

let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
  ])
    await exercise(browser, width, height)
  console.log('模拟云端回收站检查通过，覆盖预检失败、确认、取消、批量中止和刷新重试。')
} finally {
  await browser?.close()
  await server.close()
}
