import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHandler } from '../supabase/functions/childhood-film/handler.ts'

const origin = 'https://test.invalid'
const destination = 'example.oss-cn-hangzhou.aliyuncs.com'
const base = origin + '/functions/v1/childhood-film'
const version = '10000000-0000-4000-8000-000000000001'
const token = 'test.admin.session'
const prefix = 'cms-media/childhood-films/'

function lab(t) {
  const state = { version, draft: null, live: null, admin: true, corrupt: false, badRange: false }
  const files = new Map()
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, { headers, body }) => {
    assert.ok(url.startsWith(origin + '/rest/v1/rpc/'))
    const fn = url.split('/').at(-1)
    const args = JSON.parse(body)
    calls.push(fn)
    if (fn === 'cms_is_admin') {
      assert.equal(headers.get('apikey'), 'public')
      return Response.json(state.admin && headers.get('authorization') === 'Bearer ' + token)
    }
    assert.equal(headers.get('apikey'), 'sb_secret_test')
    assert.equal(headers.has('authorization'), false)
    assert.equal(args.p_destination, destination)
    if (fn === 'childhood_film_ready') return Response.json(args.p_version === state.version)
    if (fn === 'childhood_film_save') {
      assert.equal(args.p_version, state.version)
      assert.equal(args.p_bytes, files.get(prefix + args.p_name).length)
      state.draft = args.p_name
      state.version = crypto.randomUUID()
      return Response.json({ draft: state.draft, version: state.version, live: state.live })
    }
    assert.equal(fn, 'childhood_film_size')
    return Response.json(
      state.live?.name === args.p_name || (args.p_preview && state.draft === args.p_name)
        ? files.get(prefix + args.p_name).length
        : null,
    )
  })
  const oss = {
    destination,
    async put(key, bytes, type) {
      assert.ok(key.startsWith(prefix))
      assert.equal(type, 'video/' + key.split('.').at(-1))
      files.set(key, Buffer.from(bytes))
      if (state.expireOnPut) state.admin = false
      return new Response()
    },
    async get(key, range) {
      calls.push('read')
      const bytes = Buffer.from(files.get(key))
      if (state.corrupt) bytes[0] ^= 1
      const headers = new Headers({ 'Content-Length': String(bytes.length), 'X-Private': 'private' })
      if (!range || state.badRange) return new Response(bytes, { headers })
      const [, a, b] = /^bytes=(\d+)-(\d+)$/.exec(range)
      const part = bytes.subarray(Number(a), Number(b) + 1)
      headers.set('Content-Range', 'bytes ' + a + '-' + b + '/' + bytes.length)
      headers.set('Content-Length', part.length)
      return new Response(part, { headers, status: 206 })
    },
  }
  const handle = createHandler({ origin, publicKey: 'public', serverKey: 'sb_secret_test', oss })
  function request(
    path,
    { method = 'GET', auth, range, body, type = 'video/mp4', v = version, length } = {},
  ) {
    const headers = new Headers()
    if (auth) headers.set('Authorization', 'Bearer ' + auth)
    if (range) headers.set('Range', range)
    if (body) {
      headers.set('x-film-version', v)
      headers.set('Content-Type', type)
      headers.set('Content-Length', length ?? body.length)
    }
    return handle(new Request(base + path, { headers, method, body }))
  }
  const upload = (body, options) => request('/upload', { body, method: 'POST', auth: token, ...options })
  return { state, calls, files, request, upload }
}

// Small synthetic ISO-BMFF structures keep boundary tests independent of encoders.
function word(x) {
  const data = Buffer.alloc(4)
  data.writeUInt32BE(x)
  return data
}
function box(tag, ...parts) {
  const payload = Buffer.concat(parts)
  return Buffer.concat([word(payload.length + 8), Buffer.from(tag), payload])
}
function mp4(seconds = 2, codec = 'avc1') {
  const clock = Buffer.concat([Buffer.alloc(12), word(1000), word(seconds * 1000)])
  const sample = box(
    codec,
    Buffer.alloc(24),
    Buffer.from([0, 16, 0, 16]),
    Buffer.alloc(50),
    box('avcC', Buffer.from([1, 66, 0, 10, 255, 225, 0])),
  )
  const desc = box('stsd', word(0), word(1), sample)
  const video = box(
    'mdia',
    box('mdhd', clock),
    box('hdlr', Buffer.alloc(8), Buffer.from('vide')),
    box('minf', box('stbl', desc, box('stts', word(0), word(1), word(1), word(seconds * 1000)))),
  )
  return Buffer.concat([
    box('ftyp', Buffer.from('isom'), word(0)),
    box('moov', box('mvhd', clock), box('trak', video)),
    box('mdat', Buffer.alloc(4)),
  ])
}

test('only administrators upload verified, short video to a generated key', async (t) => {
  const { upload, files, state, request } = lab(t)
  const bytes = mp4()
  assert.equal((await upload(bytes, { auth: null })).status, 401)
  assert.equal((await upload(bytes, { auth: 'test.visitor.session' })).status, 403)
  assert.equal((await upload(bytes, { length: 15 * 1024 * 1024 + 1 })).status, 413)
  assert.equal((await upload(bytes, { v: crypto.randomUUID() })).status, 409)
  assert.equal((await upload(bytes, { type: 'video/webm' })).status, 415)
  for (const bad of [
    Buffer.from('https://example.invalid/video.mp4'),
    bytes.subarray(0, -1),
    mp4(0),
    mp4(31),
    mp4(1, 'hvc1'),
  ])
    assert.equal((await upload(bad)).status, 415)
  assert.equal(files.size, 0)
  state.corrupt = true
  assert.equal((await upload(bytes)).status, 502)
  assert.equal(state.draft, null)
  state.corrupt = false
  const res = await upload(bytes)
  assert.equal(res.status, 200)
  const draft = await res.json()
  assert.match(draft.draft, /^[a-f0-9-]{36}\.mp4$/)
  assert.equal(draft.live, null)
  assert.deepEqual(files.get(prefix + draft.draft), bytes)
  assert.equal((await request('/media/' + draft.draft)).status, 404)
  assert.equal((await request('/preview/' + draft.draft)).status, 401)
  assert.equal((await request('/preview/' + draft.draft, { auth: token })).status, 200)
  state.admin = false
  assert.equal((await request('/preview/' + draft.draft, { auth: token })).status, 403)
})

test('a revoked upload session cannot finalize a draft', async (t) => {
  const { upload, state, calls, request } = lab(t)
  const preflight = await request('/upload', { method: 'OPTIONS' })
  assert.equal(preflight.status, 204)
  assert.match(preflight.headers.get('Access-Control-Allow-Headers'), /x-film-version/)
  assert.equal((await request('/upload?url=https://example.invalid')).status, 404)
  assert.equal(calls.length, 0)
  state.expireOnPut = true
  assert.equal((await upload(mp4(30))).status, 403)
  assert.equal(state.draft, null)
  assert.ok(!calls.includes('childhood_film_save'))
})

test('byte ranges are checked on each request, including after withdrawal', async (t) => {
  const { request, calls, state, files } = lab(t)
  const name = version + '.mp4'
  const path = '/media/' + name
  files.set(prefix + name, Buffer.from('1234567890'))
  state.live = { name }
  const head = await request(path, { method: 'HEAD' })
  assert.equal(head.status, 200)
  assert.equal(head.body, null)
  assert.equal(head.headers.get('Content-Length'), '10')
  assert.equal(head.headers.get('Accept-Ranges'), 'bytes')
  assert.equal(await (await request(path)).text(), '1234567890')
  for (const [range, span, expected] of [
    ['bytes=1-3', '1-3', '234'],
    ['bytes=6-', '6-9', '7890'],
    ['bytes=-2', '8-9', '90'],
    ['bytes=7-17', '7-9', '890'],
  ]) {
    const res = await request(path, { range })
    assert.equal(res.status, 206)
    assert.equal(res.headers.get('Content-Range'), 'bytes ' + span + '/10')
    assert.equal(res.headers.get('Content-Type'), 'video/mp4')
    assert.equal(res.headers.get('X-Private'), null)
    assert.match(res.headers.get('Cache-Control'), /no-store/)
    assert.equal(await res.text(), expected)
  }
  for (const range of ['bytes=10-', 'bytes=9-8', 'bytes=-0', 'bytes=0-1,5-6']) {
    const res = await request(path, { range })
    assert.equal(res.status, 416)
    assert.equal(res.headers.get('Content-Range'), 'bytes */10')
  }
  state.badRange = true
  assert.equal((await request(path, { range: 'bytes=0-1' })).status, 502)
  state.live = null
  calls.length = 0
  for (const options of [{}, { method: 'HEAD' }, { range: 'bytes=0-1' }])
    assert.equal((await request(path, options)).status, 404)
  assert.deepEqual(calls, Array(3).fill('childhood_film_size'))
})

test(
  'real short H.264 MP4 and VP9 WebM containers',
  { skip: spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version']).status !== 0 },
  async (t) => {
    const { upload, state } = lab(t)
    const dir = mkdtempSync(join(tmpdir(), 'film-'))
    t.after(() => rmSync(dir, { force: true, recursive: true }))
    for (const [type, codec] of [
      ['mp4', 'libx264'],
      ['webm', 'libvpx-vp9'],
    ]) {
      const path = join(dir, 'short.' + type)
      const result = spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=size=32x24:rate=5:duration=1',
        '-c:v',
        codec,
        path,
      ])
      assert.equal(result.status, 0, result.stderr.toString())
      const data = readFileSync(path)
      const res = await upload(data, { type: 'video/' + type, v: state.version })
      assert.equal(res.status, 200)
      assert.ok((await res.json()).draft.endsWith('.' + type))
      if (type === 'webm') {
        const at = data.indexOf('V_VP9')
        assert.ok(at > 0)
        data.write('V_BAD', at)
        assert.equal((await upload(data, { type: 'video/webm', v: state.version })).status, 415)
      }
    }
  },
)
