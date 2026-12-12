// node --env-file=/tmp/child-lab/test.env tests/transfer.mjs
// Only the disposable local Supabase instance, with the add-on installed.
// Run sequentially with cloud.mjs because both exercise the lab's curation draft.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { readBackup } from '../src/backup.ts'

const env = process.env
const api = 'http://127.0.0.1:56321'
const archive = api + '/functions/v1/archive'
const app = 'http://127.0.0.1:57322'
assert(env.VITE_SUPABASE_URL === api && env.VITE_PUBLIC_ARCHIVE_URL === archive, '仅允许隔离实验环境')
for (const key of ['VITE_SUPABASE_PUBLISHABLE_KEY', 'ADMIN_EMAIL', 'ADMIN_PASSWORD'])
  assert(env[key], '缺少 ' + key)

const server = await createServer({
  server: { host: '127.0.0.1', port: 57322, strictPort: true, hmr: false },
  logLevel: 'silent',
})
const run = crypto.randomUUID().slice(0, 12)
const ids = ['a', 'b', 'c', 'd', 'e'].map((s) => 'local-' + run + '-' + s)
const [a, b, c, d, e] = ids
const name = '实验昵称' + run
const date = '2026-01-06'
const settings = {
  covers: ['h1', b, c, d, a, e],
  intro: '云端验收 lab-transfer-' + run,
  letter: '迁移信件\n' + run,
}
const errors = []
let browser, phase, blockUpload
let interruptions = 0
const step = (label) => {
  phase = label
  console.log('检查', label)
}
const button = (page, name) => page.getByRole('button', { name, exact: true })

async function admin(mobile = false) {
  const p = await browser.newPage({
    serviceWorkers: 'block',
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: mobile,
    isMobile: mobile,
  })
  p.setDefaultTimeout(20000)
  p.on('pageerror', (error) => errors.push(error.name))
  await p.route('**/*', (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin !== app && url.origin !== api) {
      errors.push('外部请求')
      return route.abort()
    }
    if (
      blockUpload &&
      req.method() === 'POST' &&
      url.pathname === '/storage/v1/object/childhood-originals/' + blockUpload
    ) {
      interruptions++
      return route.abort('failed')
    }
    return route.continue()
  })
  await p.goto(app + '/#/admin')
  await p.getByLabel('管理员邮箱').fill(env.ADMIN_EMAIL)
  await p.locator('input[type=password]').fill(env.ADMIN_PASSWORD)
  await button(p, '登录').click()
  await p.locator('.admin .adm-tabs').waitFor()
  return p
}

// Seed the same IndexedDB that the local-only version used, in an empty browser context.
async function seed(p) {
  await p.evaluate(
    async ({ ids, name, date, settings }) => {
      const { initialize, saveLocal } = await import('/src/local.ts')
      await initialize()
      const canvas = Object.assign(document.createElement('canvas'), { width: 720, height: 480 })
      const ctx = canvas.getContext('2d')
      const uploads = []
      for (const [i, id] of ids.entries()) {
        ctx.fillStyle = ['#ffb469', '#e7828b', '#4da3d6'][i % 3]
        ctx.fillRect(0, 0, 720, 480)
        ctx.fillStyle = '#fffcf5'
        ctx.font = '32px sans-serif'
        ctx.fillText(id, 60, 260)
        const blob =
          i === 4
            ? await (await fetch('/photos/k1.webp')).blob()
            : i === 3
              ? uploads[0].src
              : await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
        const src = new File([blob], id + (i === 4 ? '.webp' : '.png'), { type: blob.type })
        const thumb = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp'))
        uploads.push({
          id,
          title: id,
          caption: '记录 ' + id,
          date,
          added: 1,
          width: 720,
          height: 480,
          src,
          thumb,
          category: i === 1 ? 'kids' : 'teacher',
          child: i === 2 ? '小满' : name,
          deleted: i === 2,
        })
      }
      await saveLocal({ uploads })
      await saveLocal({ ids: ['h1'], patch: { title: '保留在备份的示例改动' } })
      await saveLocal({ settings })
    },
    { ids, name, date, settings },
  )
}

const site = (p) => p.evaluate(async () => (await import('/src/cloud/client.ts')).rpc('childhood_site_read'))
const publicSite = (p) => p.evaluate(async () => (await import('/src/cloud/settings.ts')).publicSettings())
const records = (p) =>
  p.evaluate(async (ids) => {
    const { client } = await import('/src/cloud/client.ts')
    const { data, error } = await client
      .from('cms_items')
      .select('id,status,consented,checksum,data,deleted_at,updated_at')
      .eq('kind', 'photo')
      .in('id', ids)
      .order('id')
    if (error) throw Error('无法读取迁移记录')
    return data
  }, ids)

async function runTest() {
  step('桌面端导出本机备份')
  const desktop = await admin()
  const before = await site(desktop)
  assert(
    !before.published && (!before.draft || before.draft.intro.startsWith('云端验收 lab-')),
    '仅允许更改临时验收草稿',
  )
  const baseline = await publicSite(desktop)
  await seed(desktop)
  await button(desktop, '本地档案').click()
  await desktop.getByText('当前浏览器 · 5 张').waitFor()
  const [download] = await Promise.all([
    desktop.waitForEvent('download'),
    button(desktop, '导出本机备份').click(),
  ])
  assert(download.suggestedFilename().endsWith('.cil'))
  const buffer = await readFile(await download.path())
  const backup = await readBackup(new Blob([buffer]))
  assert.deepEqual(
    backup.records.map((row) => row.id),
    ids,
  )
  assert.deepEqual(backup.settings, settings)
  assert.equal(backup.sampleEdits[0].title, '保留在备份的示例改动')
  assert(backup.records[2].deleted)
  const hashes = await Promise.all(
    backup.records.map(async (row) =>
      createHash('sha256')
        .update(await row.src.bytes())
        .digest('hex'),
    ),
  )
  await button(desktop, '关闭').click()

  step('另一台设备拒绝损坏备份，过滤示例和化名')
  const mobile = await admin(true)
  await button(mobile, '本地档案').click()
  await mobile.getByText('当前浏览器 · 0 张').waitFor()
  const picker = mobile.locator('dialog input[type=file]')
  const select = (buffer) =>
    picker.setInputFiles({ name: '实验.cil', mimeType: 'application/octet-stream', buffer })
  await select(buffer.subarray(0, -1))
  await mobile.locator('dialog [role=alert]').waitFor()
  assert.equal(await button(mobile, '导入私密草稿').count(), 0)
  await select(buffer)
  await mobile.getByText('已跳过 1 张示例照片。').waitFor()
  await mobile.getByText(/有 1 张照片的化名/).waitFor()
  await mobile.getByText(/可导入 4 张，其中 1 张/).waitFor()
  assert(await mobile.getByLabel('同时导入封面与文案').isChecked())

  step('模拟一张原件上传断网，失败时不得改动策展')
  blockUpload = hashes[1]
  await button(mobile, '导入私密草稿').click()
  const retry = button(mobile, '重试失败项')
  await retry.waitFor()
  assert(interruptions > 0)
  assert.equal(await mobile.locator('dialog [role=alert]').count(), 2)
  assert.deepEqual(await site(mobile), before)

  step('重试后校对私有原件、分类、化名、回收站、去重和封面顺序')
  blockUpload = undefined
  await retry.click()
  await mobile.getByText('已完成。', { exact: false }).waitFor()
  const saved = await site(mobile)
  assert.equal(saved.published, false)
  assert.deepEqual(saved.draft, { ...settings, covers: [b, a] })
  assert.deepEqual(await publicSite(mobile), baseline)
  const rows = await records(mobile)
  assert.deepEqual(
    rows.map((row) => row.id),
    [a, b, c],
  )
  for (const [i, row] of rows.entries()) {
    assert.equal(row.data.takenAt, date)
    assert.equal(row.data.title, row.id)
    assert.equal(row.data.story, '记录 ' + row.id)
    assert.equal(row.data.photographerType, i === 1 ? 'child' : 'teacher')
    assert.equal(row.data.visibility, 'private')
    assert.equal(!!row.deleted_at, i === 2)
    assert(!row.consented)
    assert.equal(row.checksum, hashes[i])
    const privateHash = await mobile.evaluate(async (hash) => {
      const { client } = await import('/src/cloud/client.ts')
      const { data, error } = await client.storage.from('childhood-originals').download(hash)
      if (error) throw Error('原件下载失败')
      const sum = await crypto.subtle.digest('SHA-256', await data.arrayBuffer())
      return Array.from(new Uint8Array(sum), (n) => n.toString(16).padStart(2, '0')).join('')
    }, row.checksum)
    assert.equal(privateHash, hashes[i])
    const anonymous = await fetch(api + '/storage/v1/object/public/childhood-originals/' + row.checksum, {
      redirect: 'error',
    })
    assert(anonymous.status >= 400 && anonymous.status < 500)
  }
  assert.deepEqual(rows[2].data.subjectIds, [])
  const child = rows[1].data.photographerId
  assert(child && rows[0].data.subjectIds[0] === child)
  const person = await mobile.evaluate(async (id) => {
    const { client } = await import('/src/cloud/client.ts')
    const { data } = await client
      .from('cms_items')
      .select('consented,data')
      .eq('kind', 'child')
      .eq('id', id)
      .single()
    return data
  }, child)
  assert(!person.consented && person.data.name === name && person.data.visibility === 'private')
  const catalog = await fetch(archive, { redirect: 'error', cache: 'no-store' })
  assert(catalog.ok && !(await catalog.text()).includes(run))

  step('直接从本机重复导入，不覆盖云端记录，不清除本机数据')
  await desktop.reload()
  await desktop.locator('.admin .adm-tabs').waitFor()
  await button(desktop, '本地档案').click()
  await desktop.getByLabel('同时导入封面与文案').uncheck()
  await button(desktop, '导入私密草稿').click()
  await desktop.getByText('已完成。', { exact: false }).waitFor()
  await desktop.getByText('查看重复记录').waitFor()
  assert.deepEqual(await records(desktop), rows)
  assert.deepEqual(await site(desktop), saved)
  const local = await desktop.evaluate(async () => {
    const { localSnapshot } = await import('/src/local.ts')
    const snapshot = await localSnapshot()
    return [
      snapshot.records.map((row) => row.id),
      snapshot.settings,
      snapshot.records[2].child,
      snapshot.records[2].deleted,
    ]
  })
  assert.deepEqual(local, [ids, settings, '小满', true])
  assert.deepEqual(errors, [])
  console.log('本机备份和隔离云端迁移验收通过')
}

try {
  await server.listen()
  browser = await chromium.launch({ executablePath: '/usr/bin/chromium' })
  await runTest()
} catch (error) {
  const frame = error.stack?.match(/tests\/transfer\.mjs:\d+:\d+/)?.[0]
  console.error('检查失败', phase, error.name, frame)
  process.exitCode = 1
} finally {
  await browser?.close()
  await server.close()
}
