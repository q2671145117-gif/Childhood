import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sameCatalogue } from '../src/cloud/sameCatalogue.ts'
import {
  fetchCatalog,
  fetchPublicArchive,
  growthBooks,
  projectCatalog,
  projectPublicArchive,
} from '../src/cloud/catalog.ts'

const archive = 'https://example.invalid/functions/v1/archive'
const date = '2024-02-29'
const publication = { publishedAt: '2024-03-12T10:22:21.023456+08:00', visibility: 'public' }
const future = '2999-01-01T00:00:00Z'
const album = { ...publication, id: date, date, coverId: 'art', title: '春天', story: '春日手记' }
const photographer = {
  ...publication,
  id: 'A',
  name: '小星',
  searchable: true,
  letter: '一封信',
  wish: '漫游星空',
  coverId: 'flowers',
  entries: [
    { date, visibility: 'public', text: '你好，春天' },
    { date, visibility: 'private', text: '草稿' },
    { date, visibility: 'public', text: '定时发布', publishedAt: future },
    { date, visibility: 'public', text: '已撤回', revokedAt: publication.publishedAt },
  ],
}
const children = [
  photographer,
  { ...publication, id: 'B', name: '小星', searchable: true },
  { ...publication, id: 'C', name: '小树', searchable: true },
  { ...publication, id: 'hidden', name: '未授权', searchable: false },
  { ...publication, id: 'private', name: '私密', searchable: true, visibility: 'private' },
]
const photo = {
  ...publication,
  id: 'art',
  takenAt: date,
  albumId: date,
  width: 1800,
  height: 1200,
  title: '油画',
  category: '绘画',
  teacherGroup: 'painting',
  alt: '一幅画',
  story: '水彩',
  photographerType: 'teacher',
  photographerId: 'teacher',
  photographerLabel: '摄影老师',
  subjectIds: ['A', 'hidden', 'B', 'B'],
  creatorId: 'C',
  src: archive + '/media/abc/display.webp',
  thumbSrc: '/thumb.webp',
  originalSrc: '/display.webp',
  srcSet: '/thumb.webp 300w, /display.webp 1800w',
  downloadAllowed: false,
  downloadSrc: archive + '/media/abc/display.webp?download=1',
}
const childPhoto = {
  ...photo,
  id: 'flowers',
  photographerType: 'child',
  photographerId: 'A',
  subjectIds: ['A'],
  creatorId: 'A',
  downloadAllowed: true,
}
const catalog = { albums: [album], photos: [photo, childPhoto], children }

test('maps photos, subjects, creators and photographers without merging equal names or duplicating roles', () => {
  const photos = projectCatalog(catalog, archive)
  const [teacher, kid] = photos
  assert.equal(teacher.date, date)
  assert.equal(teacher.category, 'teacher')
  assert.equal(teacher.metadata?.category, '绘画')
  assert.equal(teacher.metadata?.teacherGroup, 'painting')
  assert.equal(teacher.album?.story, '春日手记')
  assert.equal(teacher.caption, photo.story)
  assert.equal(teacher.photographerLabel, '摄影老师')
  assert.equal(teacher.child, '小星')
  assert.deepEqual(teacher.subjectIds, ['A', 'B'])
  assert.equal(teacher.creator?.id, 'C')
  assert.equal(teacher.downloadSrc, undefined)
  assert.equal(teacher.metadata?.downloadSrc, undefined)
  assert.equal(teacher.thumb, 'https://example.invalid/thumb.webp')
  assert.equal(
    teacher.metadata?.srcSet,
    'https://example.invalid/thumb.webp 300w, https://example.invalid/display.webp 1800w',
  )
  assert.equal(kid.category, 'kids')
  assert.equal(kid.child, '小星')
  assert.equal(kid.photographer?.id, 'A')
  assert.equal(kid.downloadSrc, childPhoto.downloadSrc)
  const groups = growthBooks(photos)
  assert.equal(groups.size, 3)
  assert.deepEqual(
    groups.get('A')?.photos.map((p) => p.id),
    ['art', 'flowers'],
  )
  assert.deepEqual(
    groups.get('B')?.photos.map((p) => p.id),
    ['art'],
  )
  assert.deepEqual(
    groups.get('C')?.photos.map((p) => p.id),
    ['art'],
  )
  assert.equal(groups.get('A')?.person.letter, photographer.letter)
  assert.equal(groups.get('A')?.person.wish, photographer.wish)
  assert.equal(groups.get('A')?.person.coverId, childPhoto.id)
  assert.deepEqual(groups.get('A')?.person.entries, [{ date, text: '你好，春天' }])
})

test('keeps an authorized photo anonymous if its associated identities are withheld', () => {
  const [item] = projectCatalog(
    {
      ...catalog,
      photos: [
        {
          ...childPhoto,
          photographerId: 'private',
          photographerLabel: '私密',
          creatorId: 'hidden',
          subjectIds: ['hidden'],
        },
      ],
    },
    archive,
  )
  assert.equal(item.category, 'kids')
  assert.equal(item.child, '')
  assert.equal(item.photographerLabel, undefined)
  assert.equal(item.metadata?.creatorId, undefined)
  assert.equal(item.metadata?.photographerId, undefined)
  assert.deepEqual(item.subjects, [])
  assert.equal(growthBooks([item]).size, 0)
})

test('requires a published album on the exact calendar date, and never includes home-only assets', () => {
  for (const patch of [
    { visibility: 'private' },
    { visibility: 'draft' },
    { status: 'draft' },
    { deleted: true },
    { publishedAt: future },
    { publishedAt: '2020-01-01' },
    { publishedAt: '2021-02-29T00:00:00Z' },
    { deletedAt: publication.publishedAt },
    { revokedAt: publication.publishedAt },
    { expiresAt: publication.publishedAt },
    { consented: false },
  ]) {
    assert.deepEqual(projectCatalog({ ...catalog, albums: [{ ...album, ...patch }] }, archive), [])
    assert.deepEqual(projectCatalog({ ...catalog, photos: [{ ...photo, ...patch }] }, archive), [])
  }
  for (const patch of [
    { takenAt: '2024-03-01' },
    { albumId: '2024-03-01' },
    { homeOnly: true },
    { width: 0 },
    { photographerType: 'unknown' },
  ]) {
    assert.deepEqual(projectCatalog({ ...catalog, photos: [{ ...photo, ...patch }] }, archive), [])
  }
  assert.deepEqual(projectCatalog({ ...catalog, homePhotos: [photo], photos: [] }, archive), [])
  assert.equal(projectCatalog({ ...catalog, photos: [photo, photo] }, archive).length, 1)
  assert.throws(() => projectCatalog({ photos: [photo] }, archive))
})

test('rejects insecure and private media URLs, including optional sources', () => {
  for (const src of [
    'data:text/html,test',
    'javascript:alert(1)',
    '//example.invalid/file',
    'http://example.invalid/file',
    'https://user:pass@example.invalid/file',
    'https://example.invalid/storage/v1/object/sign/cms-media/file.webp',
    'https://example.invalid/storage/v1/object/authenticated/cms-media/file.webp',
    'https://example.invalid/file?token=abc',
  ]) {
    assert.deepEqual(projectCatalog({ ...catalog, photos: [{ ...photo, src }] }, archive), [])
    const [item] = projectCatalog(
      {
        ...catalog,
        photos: [{ ...childPhoto, thumbSrc: src, originalSrc: src, downloadSrc: src, srcSet: src + ' 10w' }],
      },
      archive,
    )
    assert.equal(item.thumb, item.src)
    assert.equal(item.originalSrc, undefined)
    assert.equal(item.downloadSrc, undefined)
    assert.equal(item.metadata?.srcSet, undefined)
  }
})

test('fetches an anonymous, uncached snapshot without forwarding authentication or following redirects', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, archive)
    assert.equal(init?.credentials, 'omit')
    assert.equal(init?.cache, 'no-store')
    assert.equal(init?.headers, undefined)
    assert.equal(init?.redirect, 'error')
    return Response.json(catalog)
  })
  assert.equal((await fetchCatalog(archive)).length, 2)
  assert.equal((await fetchPublicArchive(archive)).people.length, 3)
  await assert.rejects(fetchCatalog(archive + '?token=abc'))
  assert.equal(request.mock.callCount(), 2)
  request.mock.mockImplementation(async () => new Response(null, { status: 403 }))
  await assert.rejects(fetchCatalog(archive))
})

test('local books still use names and dates while cloud books require public relationships', () => {
  const [publicItem] = projectCatalog(catalog, archive)
  const local = { ...publicItem, id: 'early', cloud: false, child: '小树', date: '2022-12-01' }
  const books = growthBooks([
    { ...local, id: 'recent', date: '2025-08-08' },
    local,
    { ...local, id: 'deleted', deleted: true },
    { ...publicItem, published: false },
    { ...publicItem, subjects: [], creator: { id: 'hidden', name: '未授权', published: false } },
  ])
  assert.equal(books.size, 1)
  assert.deepEqual(
    books.get('小树')?.photos.map((p) => p.id),
    ['early', 'recent'],
  )
})

test('standalone public writing survives even when a child has no published photos', () => {
  const letter = { ...publication, id: 'letter', name: '云朵', searchable: true, letter: '未来的你' }
  const { photos, people } = projectPublicArchive(
    {
      photos: [],
      albums: [],
      children: [...children, letter, { ...letter, id: 'unlisted', searchable: false }],
    },
    archive,
  )
  const groups = growthBooks(photos, people)
  assert.deepEqual([...groups.keys()], ['A', 'letter'])
  assert.equal(groups.get('A')?.photos.length, 0)
  assert.equal(groups.get('A')?.person.entries?.length, 1)
  assert.equal(groups.get('letter')?.person.letter, '未来的你')
})

test('同源展示图保持响应式尺寸与鉴权，区域提示不接受外部输入或改变下载链接', () => {
  const base = 'https://example.invalid/functions/v1/childhood-media/media/sample-1/'
  const src = base + 'display.webp'
  const thumb = base + 'thumb.webp'
  const medium = base + 'medium.webp'
  const hint = '?forceFunctionRegion=ap-northeast-2'
  const record = {
    ...childPhoto,
    src,
    thumbSrc: new URL(thumb).pathname,
    originalSrc: src,
    ambientSrc: base + 'ambient.webp',
    focusSrc: 'https://another.example/focus.webp',
    srcSet: thumb + ' 384w, ' + medium + ' 1280w, ' + src + ' 1920w',
    downloadSrc: src + '?download=1',
  }
  const input = { ...catalog, photos: [record] }
  const [plain] = projectPublicArchive(input, archive).photos
  assert.equal(plain.src, src)
  const [routed] = projectPublicArchive(input, archive, 'ap-northeast-2').photos
  assert.equal(routed.src, src + hint)
  assert.equal(routed.thumb, thumb + hint)
  assert.equal(routed.originalSrc, src + hint)
  assert.equal(routed.metadata?.ambientSrc, record.ambientSrc + hint)
  assert.equal(routed.metadata?.focusSrc, record.focusSrc)
  assert.equal(routed.downloadSrc, record.downloadSrc)
  assert.equal(
    routed.metadata?.srcSet,
    [thumb + hint + ' 384w', medium + hint + ' 1280w', src + hint + ' 1920w'].join(', '),
  )
  const invalid = [
    src + '?token=bad',
    src + hint,
    src + '#bad',
    src + '\n',
    base + '../storage/v1/object/sign/fake',
    src.replace('https://', 'https://username@'),
  ]
  assert.deepEqual(
    projectPublicArchive(
      { ...input, photos: invalid.map((src, n) => ({ ...record, src, id: String(n) })) },
      archive,
      'ap-northeast-2',
    ).photos,
    [],
  )
})
test('a refresh compares projected details, rights, order, albums and even a late change of credit', () => {
  const original = projectPublicArchive(catalog, archive)
  assert.equal(sameCatalogue(original, projectPublicArchive(structuredClone(catalog), archive)), true)
  const change = (diff: object) =>
    sameCatalogue(original, projectPublicArchive({ ...catalog, ...diff }, archive))
  assert.equal(change({ photos: [childPhoto, photo] }), false)
  assert.equal(change({ photos: [photo] }), false)
  assert.equal(change({ photos: [photo, { ...childPhoto, downloadAllowed: false }] }), false)
  assert.equal(change({ photos: [photo, { ...childPhoto, story: '后来' }] }), false)
  assert.equal(change({ photos: [photo, { ...childPhoto, subjectIds: ['A', 'C'] }] }), false)
  assert.equal(change({ photos: [photo, { ...childPhoto, crop: { x: 0, y: 0 } }] }), false)
  assert.equal(change({ photos: [photo, { ...childPhoto, revokedAt: publication.publishedAt }] }), false)
  assert.equal(change({ albums: [{ ...album, title: '新相册' }] }), false)
  assert.equal(
    change({ children: children.map((c) => (c.id === 'C' ? { ...c, searchable: false } : c)) }),
    false,
  )
  assert.equal(change({ children: [{ ...photographer, entries: [] }, ...children.slice(1)] }), false)
})

test('equal response bytes do not override the expiry of a photo or a public journal entry', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-01-01T00:00:00Z') })
  const input = {
    ...catalog,
    photos: [photo, { ...childPhoto, expiresAt: '2026-01-01T00:00:04Z' }],
    children: [
      {
        ...photographer,
        entries: [{ date, visibility: 'public', text: '春日', expires_at: '2026-01-01T00:00:02Z' }],
      },
    ],
  }
  const read = () => projectPublicArchive(input, archive)
  const first = read()
  t.mock.timers.tick(2000)
  const second = read()
  assert.equal(sameCatalogue(first, second), false)
  assert.equal(second.people[0].entries?.length, 0)
  t.mock.timers.tick(2000)
  const third = read()
  assert.equal(sameCatalogue(second, third), false)
  assert.equal(third.photos.length, 1)
})
