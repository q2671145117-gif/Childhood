// node --env-file=/tmp/child-lab/test.env tests/cloud.mjs
// Disposable local Supabase only. Requires the old CMS + the additive migration,
// a guest, an administrator and the synthetic fixture-teacher / fixture-child archive.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const env = process.env
const api = 'http://127.0.0.1:56321'
const archive = api + '/functions/v1/archive'
const app = 'http://127.0.0.1:57321'
assert(env.VITE_SUPABASE_URL === api && env.VITE_PUBLIC_ARCHIVE_URL === archive, '仅允许隔离实验环境')
for (const key of [
  'VITE_SUPABASE_PUBLISHABLE_KEY',
  'ADMIN_EMAIL',
  'ADMIN_PASSWORD',
  'GUEST_EMAIL',
  'GUEST_PASSWORD',
])
  assert(env[key], '缺少 ' + key)

async function catalog() {
  const res = await fetch(archive, { redirect: 'error', cache: 'no-store' })
  assert.equal(res.status, 200)
  const data = await res.json()
  assert(!/fixture-(private|draft|withdrawn)|未公开档案|kid-c/.test(JSON.stringify(data)))
  return data.photos
}

const server = await createServer({
  server: { host: '127.0.0.1', port: 57321, strictPort: true, hmr: false },
  logLevel: 'silent',
})
let browser
let phase
let withdrawTestContent
const step = (label) => {
  phase = label
  console.log('检查', label)
}
const errors = []

async function newPage(mobile = false) {
  const page = await browser.newPage({
    serviceWorkers: 'block',
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: mobile,
    isMobile: mobile,
  })
  page.setDefaultTimeout(15000)
  page.on('pageerror', (error) => errors.push(error.name))
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== api && url.origin !== app) {
      errors.push('外部网络请求')
      return route.abort()
    }
    if (mobile && url.origin === api) {
      const request = route.request()
      const headers = await request.allHeaders()
      const key = env.VITE_SUPABASE_PUBLISHABLE_KEY
      const publicRpc =
        ['/rest/v1/rpc/childhood_public_settings', '/rest/v1/rpc/childhood_public_film'].includes(
          url.pathname,
        ) &&
        request.method() === 'POST' &&
        headers.apikey === key &&
        request.postData() === '{}'
      const publicPhoto =
        (url.href === archive || url.href.startsWith(archive + '/')) && request.method() === 'GET'
      if (
        (!publicRpc && !publicPhoto) ||
        headers.cookie ||
        (headers.authorization && headers.authorization !== 'Bearer ' + key)
      ) {
        errors.push('访客请求非公开接口或携带了登录凭据')
        return route.abort()
      }
    }
    return route.continue()
  })
  return page
}

async function login(role) {
  const page = await newPage()
  await page.goto(app + '/#/admin')
  await page.getByLabel('管理员邮箱').fill(env[role + '_EMAIL'])
  await page.locator('input[type=password]').fill(env[role + '_PASSWORD'])
  const [permission] = await Promise.all([
    page.waitForResponse(
      (r) => r.url() === api + '/rest/v1/rpc/cms_is_admin' && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: '登录', exact: true }).click(),
  ])
  assert.equal(await permission.json(), role === 'ADMIN')
  return page
}

async function run() {
  step('旧版公开档案与多人物映射')
  const existing = await catalog()
  const find = (rows, id) => rows.find((p) => p.id === id)
  const teacher = find(existing, 'fixture-teacher')
  const child = find(existing, 'fixture-child')
  assert(teacher && child, '请准备隔离测试样本')
  const visitor = await newPage(true)
  // A full navigation forces a new public snapshot even on hash-based routes.
  let n = 0
  const visit = (route) => visitor.goto(app + '/?visit=' + ++n + '#/' + route)
  await visit('growth/kid-a')
  await visitor.locator('.binding').waitFor()
  await visitor.locator('.scene-links').getByText('长卷').click()
  const book = visitor.locator('.ar-pages')
  for (const label of [teacher.title, child.title, '测试日记'])
    await book.getByText(label, { exact: true }).waitFor()
  const projection = await visitor.evaluate(async (url) => {
    const { fetchCatalog } = await import('/src/cloud/catalog.ts')
    const all = await fetchCatalog(url)
    const a = all.find((p) => p.id === 'fixture-teacher'),
      b = all.find((p) => p.id === 'fixture-child')
    return [a.category, a.subjectIds, a.creatorId, a.caption, b.category, b.photographerId, b.child]
  }, archive)
  assert.deepEqual(projection, [
    'teacher',
    ['kid-a', 'kid-b'],
    'kid-b',
    teacher.story,
    'kids',
    'kid-b',
    '虚构乙',
  ])

  step('普通账号拒绝，管理员登录')
  const guest = await login('GUEST')
  await guest.getByRole('alert').filter({ hasText: '没有管理员权限' }).waitFor()
  assert.equal(await guest.locator('.adm-tabs').count(), 0)
  await guest.close()
  const admin = await login('ADMIN')
  await admin.locator('.admin .adm-tabs').waitFor()
  const save = (change) => admin.evaluate(async (c) => (await import('/src/store.ts')).save(c), change)
  const site = () =>
    admin.evaluate(async () => (await import('/src/cloud/client.ts')).rpc('childhood_site_read'))
  const publicSite = () =>
    visitor.evaluate(async () => (await import('/src/cloud/settings.ts')).publicSettings())
  const before = await site()
  assert(
    !before.published && (!before.draft || before.draft.intro.startsWith('云端验收 lab-')),
    '暂不覆盖其他实验的策展配置',
  )
  const baseline = await publicSite()

  step('三张合成照片批量上传、压缩及同文件去重')
  const runId = 'lab-' + crypto.randomUUID()
  const ids = ['a', 'b', 'c'].map((s) => runId + '-' + s)
  const [a, b, c] = ids
  const date = '2026-09-03',
    moved = '2026-09-04'
  const upload = await admin.evaluate(
    async ({ ids, date }) => {
      const { save } = await import('/src/store.ts')
      const uploads = []
      for (const [i, id] of ids.entries()) {
        const canvas = Object.assign(document.createElement('canvas'), { width: 1500, height: 1000 })
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = ['#efa387', '#92dcfb', '#7d965d'][i]
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.fillStyle = 'white'
        ctx.font = '40px sans-serif'
        ctx.fillText(id, 80, 500)
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
        const src = new File([blob], id + '.png', { type: blob.type })
        uploads.push({
          id,
          title: id,
          caption: '临时测试',
          date,
          width: canvas.width,
          height: canvas.height,
          child: '',
          category: 'teacher',
          src,
          thumb: blob,
        })
      }
      const report = await save({ uploads })
      const duplicate = await save({ uploads: [{ ...uploads[0], id: ids[0] + '-copy' }] })
      return { report, duplicate }
    },
    { ids, date },
  )
  assert.equal(upload.report.saved, 3)
  assert.equal(upload.report.failed.length, 0)
  assert.equal(upload.duplicate.saved, 0)
  assert.equal(upload.duplicate.duplicates.length, 1)
  const records = () =>
    admin.evaluate(
      async (ids) => {
        const { client } = await import('/src/cloud/client.ts')
        const { data, error } = await client
          .from('cms_items')
          .select('id,status,consented,media_key,checksum,data,deleted_at')
          .eq('kind', 'photo')
          .in('id', ids)
        if (error) throw Error('无法读取实验照片')
        return data
      },
      [...ids, a + '-copy'],
    )
  const rows = await records()
  assert.equal(rows.length, 3)
  assert.equal(new Set(rows.map((p) => p.checksum)).size, 3)
  const url = (id, size = 'display') => archive + '/media/' + find(rows, id).media_key + '/' + size + '.webp'
  const unavailable = async (path) => {
    const res = await fetch(path, { redirect: 'error' })
    assert.equal(res.status, 404)
  }
  for (const row of rows) {
    assert(row.status === 'draft' && row.data.visibility === 'private' && !row.consented)
    await unavailable(url(row.id))
  }
  const visible = async (expected) => {
    const photos = await catalog()
    assert.deepEqual(
      photos
        .filter((p) => ids.includes(p.id))
        .map((p) => p.id)
        .sort(),
      expected,
    )
    return photos
  }
  await visible([])
  assert.deepEqual(await site(), before)
  assert.deepEqual(await publicSite(), baseline)

  step('私密封面禁止公开，照片批量授权发布与跨设备浏览')
  const settings = { intro: '云端验收 ' + runId, letter: '给未来 ' + runId, covers: [c] }
  withdrawTestContent = async () => {
    const current = await site()
    if (current.published && current.draft?.intro === settings.intro) await save({ siteAction: 'unpublish' })
    const remaining = (await catalog()).filter((p) => ids.includes(p.id)).map((p) => p.id)
    if (remaining.length) await save({ ids: remaining, action: 'unpublish' })
  }
  await save({ settings })
  await assert.rejects(save({ siteAction: 'publish' }), /封面/)
  assert.deepEqual(await publicSite(), baseline)
  await save({ ids: [a, b], action: 'publish' })
  await visible([a, b])
  await unavailable(url(c, 'thumb'))
  const widths = { display: 1500, medium: 1280, thumb: 384, focus: 256, ambient: 64 }
  for (const [size, width] of Object.entries(widths)) {
    const decoded = await visitor.evaluate(
      async (path) => {
        const res = await fetch(path, { redirect: 'error', credentials: 'omit' })
        const blob = await res.blob()
        const bitmap = await createImageBitmap(blob)
        const result = [res.status, blob.type, bitmap.width]
        bitmap.close()
        return result
      },
      url(a, size),
    )
    assert.deepEqual(decoded, [200, 'image/webp', width])
  }
  await unavailable(url(a) + '?download=1')
  const gallery = async (route, name) => {
    await visit(route)
    await visitor.getByRole('link', { name: '总览', exact: true }).click()
    const grid = visitor.locator('.contact')
    await grid.waitFor()
    await grid.getByText(name, { exact: true }).waitFor()
    assert.equal(await grid.getByText(c, { exact: true }).count(), 0)
    return grid
  }
  const mine = await gallery('teacher', a)
  await mine.getByText(a, { exact: true }).click()
  await visitor.locator('.pv').waitFor()

  step('批量调整展厅与拍摄日，文字修改须另行发布')
  await save({ ids: [a, b], patch: { category: 'kids', date: moved } })
  const switched = await visible([a, b])
  for (const id of [a, b]) {
    const item = find(switched, id)
    assert(item.photographerType === 'child' && item.albumId === moved && item.takenAt === moved)
  }
  assert.equal(await (await gallery('teacher', teacher.title)).getByText(a, { exact: true }).count(), 0)
  await gallery('kids', a)
  await visit('dates/' + moved)
  await visitor.locator('.ar-contact').getByAltText(b, { exact: true }).waitFor()
  const title = a + '-edited'
  await save({ ids: [a], patch: { title, caption: '新故事' } })
  assert.equal(find(await visible([a, b]), a).title, a)
  await save({ ids: [a], action: 'publish' })
  assert.equal(find(await visible([a, b]), a).story, '新故事')

  step('独立策展草稿、封面、首页文字及写给未来')
  settings.covers = [a]
  await save({ settings })
  assert.deepEqual(await publicSite(), baseline)
  await save({ siteAction: 'publish' })
  assert.deepEqual(await publicSite(), settings)
  await visit('')
  await visitor.locator('.frames .live').getByAltText(title).waitFor()
  await visitor.locator('.story-note').getByText(settings.intro).waitFor()
  await visit('future')
  await visitor.getByText('轻触拆信').click()
  await visitor.locator('.letter', { hasText: settings.letter }).waitFor()

  step('撤回并检查旧链接、回收恢复、旧版公开记录未被改写')
  await save({ ids: [a], action: 'unpublish' })
  await visible([b])
  await unavailable(url(a))
  await unavailable(url(a, 'thumb'))
  assert.deepEqual((await publicSite()).covers, [])
  await save({ siteAction: 'unpublish' })
  assert.deepEqual(await publicSite(), baseline)
  await save({ ids: [b], patch: { deleted: true } })
  await visible([])
  await unavailable(url(b))
  assert(find(await records(), b).deleted_at)
  await save({ ids: [b], patch: { deleted: false } })
  const restored = find(await records(), b)
  assert(
    !restored.deleted_at && restored.status === 'draft' && restored.media_key === find(rows, b).media_key,
  )
  await unavailable(url(b))
  const final = await visible([])
  withdrawTestContent = null
  for (const p of [teacher, child]) assert.deepEqual(find(final, p.id), p)
  await admin.evaluate(async () => (await import('/src/store.ts')).signOut())
  await admin.locator('input[type=password]').waitFor()
  assert.deepEqual(errors, [])
  console.log('隔离云端浏览器验收通过')
}

try {
  await server.listen()
  browser = await chromium.launch({ executablePath: '/usr/bin/chromium' })
  await run()
} catch (error) {
  // Never echo Playwright call logs, credentials, signed URLs or HTTP payloads.
  const frame = error.stack?.match(/tests\/cloud\.mjs:\d+:\d+/g)
  console.error('检查失败', phase, error.name, frame)
  if (withdrawTestContent) await withdrawTestContent().catch(() => console.error('撤回本次实验记录时失败'))
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
}
