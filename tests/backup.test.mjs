import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { makeBackup, planImport, readBackup } from '../src/backup.ts'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+r66UAAAAASUVORK5CYII=',
  'base64',
)
const file = (data = png, name = '夏日.png') =>
  new File([data], name, { type: 'image/png', lastModified: 123 })
const first = {
  id: 'local-1-2-3-4',
  category: 'teacher',
  title: '午后',
  caption: '雨过天晴',
  child: '小满',
  date: '2024-02-29',
  added: 1721612345667.5,
  width: 1,
  height: 1,
  src: file(),
  thumb: new Blob([png], { type: 'image/png' }),
}
const second = { ...first, id: 'local-5-6-7-8', child: '测试化名', category: 'kids', deleted: true }
const snapshot = {
  records: [first, second],
  settings: { intro: '自己写的介绍', letter: '一封信\n两段话', covers: ['h2', second.id, first.id] },
  custom: true,
  sampleEdits: [
    {
      ...first,
      id: 'h2',
      title: '修改过的样片',
      src: 'https://example.invalid/private',
      thumb: 'https://example.invalid/unsigned',
    },
  ],
}

test('backup preserves files, dates, names, edits, bin and settings without copying URLs or extra fields', async () => {
  const progress = []
  const backup = await makeBackup(
    {
      ...snapshot,
      records: [
        {
          ...first,
          metadata: { access_token: 'do-not-copy' },
          originalSrc: 'https://example.invalid/private',
        },
        second,
      ],
    },
    (done, total) => progress.push([done, total]),
  )
  assert.doesNotMatch(await backup.text(), /example\.invalid|do-not-copy/)
  const restored = await readBackup(backup, (done, total) => progress.push([done, total]))
  assert.deepEqual(progress, [
    [1, 2],
    [2, 2],
    [1, 2],
    [2, 2],
  ])
  assert.deepEqual(restored.settings, snapshot.settings)
  assert.equal(restored.custom, true)
  assert.equal(restored.sampleEdits[0].title, snapshot.sampleEdits[0].title)
  assert.equal(restored.sampleEdits[0].src, undefined)
  assert.equal(restored.records.length, 2)
  for (const [i, item] of restored.records.entries()) {
    const source = snapshot.records[i]
    for (const key of [
      'id',
      'category',
      'date',
      'child',
      'caption',
      'title',
      'added',
      'width',
      'height',
      'deleted',
    ]) {
      assert.equal(item[key], source[key])
    }
    assert.equal(item.src.name, source.src.name)
    assert.equal(item.src.lastModified, source.src.lastModified)
    for (const content of [item.src, item.thumb]) {
      assert.equal(content.type, 'image/png')
      assert.deepEqual(Buffer.from(await content.arrayBuffer()), png)
    }
  }
})

test('import preserves bin and custom settings, omits demo edits, aliases and unavailable covers', async () => {
  const names = new Set(['小满'])
  for (const source of [snapshot, await readBackup(await makeBackup(snapshot))]) {
    const plan = await planImport(source, names)
    assert.equal(plan.uploads.length, 2)
    assert.equal(plan.skippedNames, 1)
    assert.equal(plan.uploads[0].child, '')
    assert.equal(plan.uploads[1].child, second.child)
    assert.equal(plan.uploads[1].deleted, true)
    assert.deepEqual(plan.settings, { ...snapshot.settings, covers: [first.id] })
    assert.deepEqual(source.settings, snapshot.settings)
    assert.equal(source.records[0].child, '小满')
  }
})

test('import excludes all bundled assets even as renamed uploads and never carries default settings', async () => {
  const base = new URL('../public/photos/', import.meta.url)
  const records = readdirSync(base)
    .filter((name) => name.endsWith('.webp'))
    .map((name, i) => ({
      ...first,
      id: 'local-' + i,
      src: new File([readFileSync(new URL(name, base))], 'renamed.webp', { type: 'image/webp' }),
    }))
  assert.ok(records.length)
  const plan = await planImport({ ...snapshot, records, custom: false }, new Set())
  assert.equal(plan.skippedPhotos, records.length)
  assert.equal(plan.uploads.length, 0)
  assert.equal(plan.settings, undefined)
})

test('corrupt manifest, changed photo, truncated file and trailing data cannot be imported', async () => {
  const backup = await makeBackup(snapshot)
  const valid = new Uint8Array(await backup.arrayBuffer())
  const flip = (i) => new Blob([valid.slice(0, i), Uint8Array.of(valid[i] ^ 1), valid.slice(i + 1)])
  await assert.rejects(readBackup(flip(80)), /目录校验失败/)
  await assert.rejects(readBackup(flip(valid.length - 1)), /照片校验失败/)
  await assert.rejects(readBackup(backup.slice(0, -3)))
  await assert.rejects(readBackup(new Blob([backup, 'x'])))
})

test('unsafe filenames, disguised markup, malformed dates and invalid or duplicate IDs cannot be imported', async () => {
  for (const records of [
    [{ ...first, src: file(png, '../test.png') }],
    [{ ...first, src: file('<svg/>') }],
    [{ ...first, date: '2023-02-29' }],
    [{ ...first, id: 'h1' }],
    [first, first],
  ]) {
    await assert.rejects(async () => readBackup(await makeBackup({ ...snapshot, records })))
  }
})

test('multi-block originals round-trip and a change in the last block is detected', async () => {
  const data = new Uint8Array(8 * 1024 * 1024 + 1)
  data.set(png)
  const backup = await makeBackup({ ...snapshot, records: [{ ...first, src: file(data) }] })
  const { records } = await readBackup(backup)
  assert.deepEqual(new Uint8Array(await records[0].src.arrayBuffer()), data)
  const i = backup.size - first.thumb.size - 1
  await assert.rejects(readBackup(new Blob([backup.slice(0, i), 'X', backup.slice(i + 1)])), /照片校验失败/)
})
