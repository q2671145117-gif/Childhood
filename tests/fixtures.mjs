import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
// Run once on a fresh, isolated CMS with a lab administrator. Requires ImageMagick.
const env = process.env
const root = env.VITE_SUPABASE_URL
assert(root === 'http://127.0.0.1:56321' && env.VITE_PUBLIC_ARCHIVE_URL === root + '/functions/v1/archive')
assert(env.ADMIN_EMAIL && env.ADMIN_PASSWORD && env.VITE_SUPABASE_PUBLISHABLE_KEY)
const auth = { apikey: env.VITE_SUPABASE_PUBLISHABLE_KEY }
const json = { 'Content-Type': 'application/json' }
async function request(path, body = null, key = auth) {
  const options = {
    method: body ? 'POST' : 'GET',
    headers: { ...key, ...json },
    redirect: 'error',
    body: body ? JSON.stringify(body) : undefined,
  }
  const response = await fetch(root + path, options)
  if (!response.ok) {
    const reason = await response.json().catch(() => ({}))
    throw Error(path + ' -> ' + response.status + ' ' + reason.message)
  }
  return response.json()
}
const { access_token } = await request('/auth/v1/token?grant_type=password', {
  email: env.ADMIN_EMAIL,
  password: env.ADMIN_PASSWORD,
})
auth.Authorization = 'Bearer ' + access_token
const rpc = (name, data) => request('/rest/v1/rpc/' + name, data)
const archive = () => request('/functions/v1/archive', null, {})
assert.equal((await archive()).photos.length, 0, '仅允许空白实验实例')
const ids = ['fixture-teacher', 'fixture-child', 'fixture-private', 'fixture-draft', 'fixture-withdrawn']
const docs = [
  {
    kind: 'child',
    id: 'kid-a',
    data: {
      name: '虚构甲',
      visibility: 'public',
      searchable: true,
      entries: [{ date: '2025-06-01', text: '测试日记', visibility: 'public' }],
    },
  },
  { kind: 'child', id: 'kid-b', data: { name: '虚构乙', visibility: 'public', searchable: true } },
  { kind: 'child', id: 'kid-c', data: { name: '未公开档案', visibility: 'private', searchable: false } },
]
let hiddenURL
for (const [index, id] of ids.entries()) {
  const img = execFileSync('convert', [
    '-size',
    '96x72',
    'xc:' + ['salmon', 'lightblue', 'darkblue', 'lime', 'green'][index],
    'webp:-',
  ])
  const checksum = createHash('sha256').update(img).digest('hex')
  const claim = await rpc('cms_claim_photo_import', { p_checksum: checksum })
  if (claim.match) throw Error('fixture already exists')
  const { media_key } = claim
  if (index === 4) hiddenURL = root + '/functions/v1/archive/media/' + media_key + '/thumb.webp'
  for (const name of ['display', 'medium', 'thumb', 'focus', 'ambient']) {
    const endpoint = root + '/storage/v1/object/cms-media/' + media_key + '/' + name + '.webp'
    const uploaded = await fetch(endpoint, {
      headers: { ...auth, 'Content-Type': 'image/webp' },
      redirect: 'error',
      method: 'POST',
      body: img,
    })
    if (!uploaded.ok) {
      console.log(uploaded.status, (await uploaded.json()).message)
      throw Error('upload failed')
    }
  }
  docs.push({
    kind: 'photo',
    id,
    media_key,
    checksum,
    data: {
      takenAt: '2025-06-01',
      photographerType: index === 1 ? 'child' : 'teacher',
      photographerId: index === 1 ? 'kid-b' : 'teacher',
      subjectIds: index === 0 ? ['kid-a', 'kid-b', 'kid-c'] : ['kid-a'],
      creatorId: index === 0 ? 'kid-b' : 'kid-a',
      width: 96,
      height: 72,
      story: '历史故事' + index,
      activity: '测试活动',
      theme: '测试主题',
      downloadAllowed: false,
      category: '历史分类',
      title: ['历史照片甲', '历史照片乙', '私密样本', '未发布样本', '已撤回样本'][index],
      visibility: index === 2 ? 'private' : 'public',
    },
  })
}
const count = await rpc('cms_save_items', { p_items: docs })
assert.equal(count, docs.length)
const targets = docs
  .filter(({ id }) => !['kid-c', 'fixture-private', 'fixture-draft'].includes(id))
  .map(({ id, kind }) => ({ id, kind }))
const publish = await rpc('cms_change', { p_action: 'publish', p_targets: targets, p_consent: true })
assert.equal(publish.ok, true, publish.error)
const first = await archive()
assert.equal(first.photos.length, 3)
const media = await fetch(hiddenURL)
assert.equal(media.status, 200)
const remove = await rpc('cms_change', {
  p_action: 'unpublish',
  p_targets: [{ kind: 'photo', id: 'fixture-withdrawn' }],
})
assert.equal(remove.ok, true, remove.error)
assert.equal((await fetch(hiddenURL)).status, 404)
const live = await archive()
assert.equal(live.photos.length, 2)
assert.equal(live.children.length, 2)
assert.equal(live.albums.length, 1)
assert.deepEqual(live.photos.find((p) => p.id === 'fixture-teacher').subjectIds, ['kid-a', 'kid-b'])
assert.equal(JSON.stringify(live).includes('未公开档案'), false)
console.log(
  'Real local Supabase: 25 private WebP uploads, three children, five photo records, two visible, revoked 404, private child excluded.',
)
