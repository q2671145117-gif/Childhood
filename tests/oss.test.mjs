import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { createHandler } from '../supabase/functions/childhood-media/handler.ts'
import { checkEditorCopy } from '../scripts/edge-editor.mjs'

const origin = 'https://archive.example.invalid'
const destination = 'bucket.example.invalid'
const key = 'd17a2f06-5053-4831-b2a8-5505dd972c63'
const name = key + '/display.webp'
const path = 'cms-media/' + name
const photo = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64')
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+r66UAAAAASUVORK5CYII=',
  'base64',
)
const digest = (data) => createHash('sha256').update(data).digest('hex')
const original = 'childhood-originals/' + digest(png)
const image = (bytes) => new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } })

// Separate source, destination and receipts so a lost reply can leave a real
// object at the destination without authorizing a later read.
function gallery(t) {
  const state = { mode: 'copy', target: true, live: true, download: false }
  const source = new Map([[path, photo]])
  const stored = new Map()
  const receipts = new Map()
  const calls = []
  const sourceId = '25c5de3d-b91a-4d93-8791-dff37d550f22'
  const updated = '2026-12-20T12:00:00Z'
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const headers = opts.headers
    if (url === origin + '/rest/v1/rpc/cms_is_admin') {
      const admin = headers.get('apikey') === 'public' && headers.get('authorization') === 'Bearer admin'
      return Response.json(admin)
    }
    if (headers.get('apikey') !== 'sb_secret_test' || headers.has('authorization'))
      return new Response(null, { status: 403 })
    if (url.startsWith(origin + '/storage/v1/object/')) {
      const object = url.slice((origin + '/storage/v1/object/').length)
      calls.push(['source', object])
      return source.has(object) ? image(source.get(object)) : new Response(null, { status: 404 })
    }
    const rpc = url.split('/').at(-1)
    const args = JSON.parse(opts.body)
    calls.push([rpc, args])
    if (rpc === 'cms_media_is_live')
      return Response.json(state.live && args.p_media_key === key && (!args.p_download || state.download))
    if (args.p_destination !== destination) return new Response(null, { status: 403 })
    const object = args.p_bucket + '/' + args.p_name
    const bytes = source.get(object)
    const receipt = receipts.get(object)
    if (rpc === 'childhood_oss_lookup')
      return Response.json({
        mode: state.mode,
        target: state.target,
        sourceId: bytes ? sourceId : null,
        updated: bytes ? updated : null,
        sourceBytes: bytes?.length ?? null,
        sha256: receipt?.p_sha256 ?? null,
        bytes: receipt?.p_bytes ?? null,
        verified: !!receipt && !!bytes,
      })
    if (rpc === 'childhood_oss_confirm') {
      receipts.set(object, args)
      return new Response(null, { status: 204 })
    }
    if (rpc === 'childhood_oss_inventory') return Response.json({ items: [], next: null })
    if (rpc === 'childhood_oss_list') return Response.json(['display.webp'])
    throw Error('Unexpected RPC')
  })
  const oss = {
    destination,
    async request(object, body, type) {
      calls.push(body ? ['write', object, type] : ['read', object])
      const status = body ? state.rejectWrite : state.rejectRead
      if (status) return new Response('PRIVATE_OSS_ERROR', { status, headers: { 'x-oss-id': 'SENSITIVE' } })
      if (body) {
        if (stored.has(object)) return new Response(null, { status: 409 })
        stored.set(object, Buffer.from(body))
        if (state.interrupt) throw Error('Lost write response')
        return new Response()
      }
      return stored.has(object) ? image(stored.get(object)) : new Response(null, { status: 404 })
    },
  }
  const handle = createHandler({ origin, serverKey: 'sb_secret_test', publicKey: 'public', oss })
  function request(route, method = 'GET', body, token = 'admin') {
    const headers = new Headers()
    if (token) headers.set('Authorization', 'Bearer ' + token)
    if (body) headers.set('Content-Length', String(Buffer.byteLength(body)))
    return handle(new Request(origin + '/functions/v1/childhood-media' + route, { method, headers, body }))
  }
  const copy = (bucket = 'cms-media', file = name) =>
    request('/copy', 'POST', JSON.stringify({ bucket, name: file }))
  const view = (suffix = '', method = 'GET') => request('/media/' + name + suffix, method, null, '')
  return { state, source, stored, receipts, calls, request, copy, view, sourceId, updated }
}

test('the single file for Supabase Dashboard matches the CLI function', checkEditorCopy)

test('only the authorized uploader sees a bounded failure phase, never OSS detail', async (t) => {
  const { state, request, receipts, stored, source, copy } = gallery(t)
  source.delete(path)
  state.mode = 'oss'
  for (const [status, suffix] of [
    [403, '-denied'],
    [404, '-rejected'],
    [429, '-limited'],
    [503, ''],
    [408, ''],
  ]) {
    for (const phase of ['write', 'read']) {
      stored.clear()
      state.rejectWrite = phase === 'write' ? status : 0
      state.rejectRead = phase === 'read' ? status : 0
      const res = await request('/object/' + path, 'PUT', photo)
      assert.equal(res.status, 502)
      assert.equal(res.headers.get('X-Childhood-Media'), phase + suffix)
      assert.equal(res.headers.get('Access-Control-Expose-Headers'), 'X-Childhood-Media')
      assert.equal(res.headers.get('x-oss-id'), null)
      assert.equal(await res.text(), '')
      assert.equal(receipts.size, 0)
      assert.equal(stored.size, phase === 'write' ? 0 : 1)
    }
  }
  const visitor = await request('/object/' + path, 'PUT', photo, 'visitor')
  assert.equal(visitor.status, 403)
  assert.equal(visitor.headers.get('X-Childhood-Media'), null)
  source.set(path, photo)
  const old = await copy()
  assert.equal(old.status, 502)
  assert.equal(old.headers.get('X-Childhood-Media'), null)
  assert.equal(receipts.size, 0)
})

test('the public startup check never reads storage, exposes configuration or grants access', async (t) => {
  const { request, calls } = gallery(t)
  const check = await request('/health', 'GET', null, '')
  assert.equal(check.status, 200)
  assert.deepEqual(await check.json(), { service: 'childhood-media', status: 'ok' })
  assert.match(check.headers.get('cache-control'), /no-store/)
  assert.equal((await request('/health', 'POST', null, '')).status, 401)
  assert.equal((await request('/health/inventory', 'GET', null, '')).status, 401)
  assert.deepEqual(calls, [])
})

test('private operations need an administrator and bind list and inventory to the configured bucket', async (t) => {
  const { request, calls } = gallery(t)
  for (const [route, method] of [
    ['/inventory', 'GET'],
    ['/copy', 'POST'],
    ['/list/' + key, 'GET'],
    ['/object/' + path, 'GET'],
    ['/object/' + path, 'PUT'],
  ]) {
    assert.equal((await request(route, method, null, '')).status, 401)
    assert.equal((await request(route, method, null, 'visitor')).status, 403)
  }
  assert.equal((await request('/inventory?after=wrong')).status, 400)
  assert.deepEqual(calls, [])
  assert.equal((await request('/inventory?after=' + key)).status, 200)
  assert.deepEqual(await (await request('/list/' + key)).json(), ['display.webp'])
  assert.deepEqual(calls, [
    ['childhood_oss_inventory', { p_after: key, p_destination: destination }],
    ['childhood_oss_list', { p_key: key, p_destination: destination }],
  ])
})

test('every public GET, download and HEAD rechecks consent, including after revocation', async (t) => {
  const { state, view, request, copy, calls, source } = gallery(t)
  assert.equal((await copy()).status, 200)
  source.clear()
  const preview = await view()
  assert.equal(preview.headers.get('Content-Type'), 'image/webp')
  assert.match(preview.headers.get('Cache-Control'), /no-store/)
  assert.deepEqual(Buffer.from(await preview.arrayBuffer()), photo)
  assert.deepEqual(calls.at(-1), ['read', path])
  assert.equal((await view('?download=1')).status, 404)
  state.download = true
  const download = await view('?download=1')
  assert.match(download.headers.get('Content-Disposition'), /^attachment;/)
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), photo)
  assert.equal((await request('/media/' + key + '/thumb.webp?download=1')).status, 404)
  const head = await view('', 'HEAD')
  assert.equal(head.status, 200)
  assert.equal(head.body, null)
  state.live = false
  calls.length = 0
  for (const [suffix, method] of [
    ['', 'GET'],
    ['', 'HEAD'],
    ['?download=1', 'GET'],
  ])
    assert.equal((await view(suffix, method)).status, 404)
  assert.deepEqual(
    calls.map(([rpc]) => rpc),
    Array(3).fill('cms_media_is_live'),
  )
  assert.equal((await request('/object/' + path)).status, 200)
})

test('copy allows only known private object paths in the selected mode and destination', async (t) => {
  const { state, copy, request, calls, stored } = gallery(t)
  for (const [bucket, file] of [
    ['other', name],
    ['cms-media', 'https://other.invalid/photo'],
    ['cms-media', key + '/private.webp'],
    ['cms-media', key + '/x/display.webp'],
    ['childhood-originals', name],
  ])
    assert.equal((await copy(bucket, file)).status, 400)
  assert.deepEqual(calls, [])
  assert.equal((await copy('cms-media', key + '/thumb.webp')).status, 404)
  state.mode = 'supabase'
  assert.equal((await copy()).status, 409)
  state.mode = 'copy'
  assert.equal((await request('/object/' + path, 'PUT', photo)).status, 409)
  state.target = false
  assert.equal((await copy()).status, 409)
  state.mode = 'oss'
  assert.equal((await request('/object/' + path, 'PUT', photo)).status, 409)
  assert.equal(stored.size, 0)
  assert.ok(calls.every(([rpc]) => rpc === 'childhood_oss_lookup'))
})

test('a lost write response is recoverable and duplicate copies reuse a verified receipt', async (t) => {
  const { state, copy, calls, stored, receipts, sourceId, updated } = gallery(t)
  state.interrupt = true
  assert.equal((await copy()).status, 503)
  assert.deepEqual(stored.get(path), photo)
  assert.equal(receipts.size, 0)
  state.interrupt = false
  assert.deepEqual(await (await copy()).json(), { verified: true })
  assert.deepEqual(calls.at(-2), ['read', path])
  assert.deepEqual(receipts.get(path), {
    p_bucket: 'cms-media',
    p_name: name,
    p_destination: destination,
    p_bytes: photo.length,
    p_sha256: digest(photo),
    p_source_id: sourceId,
    p_source_updated: updated,
  })
  calls.length = 0
  assert.equal((await copy()).status, 200)
  assert.deepEqual(
    calls.map(([rpc]) => rpc),
    ['childhood_oss_lookup'],
  )
})

test('a conflicting destination fails byte verification and never gets a receipt', async (t) => {
  const { stored, receipts, copy } = gallery(t)
  for (const bytes of [Buffer.alloc(photo.length), photo.subarray(0, 7), Buffer.concat([photo, photo])]) {
    stored.set(path, bytes)
    assert.equal((await copy()).status, 409)
    assert.deepEqual(stored.get(path), bytes)
    assert.equal(receipts.size, 0)
  }
})

test('verified reads fall back only to the same authorized source and fail closed without one', async (t) => {
  const { state, source, stored, copy, view, calls } = gallery(t)
  assert.equal((await copy()).status, 200)
  calls.length = 0
  stored.delete(path)
  assert.deepEqual(Buffer.from(await (await view()).arrayBuffer()), photo)
  assert.deepEqual(calls.slice(-2), [
    ['read', path],
    ['source', path],
  ])
  state.target = false
  calls.length = 0
  stored.set(path, photo)
  assert.equal((await view()).status, 200)
  assert.ok(!calls.some(([operation]) => operation === 'read'))
  source.clear()
  assert.equal((await view()).status, 503)
})

test('OSS accepts immutable WebP uploads and hash-matched originals, never serving an original', async (t) => {
  const { state, request, source, receipts, stored, calls } = gallery(t)
  state.mode = 'oss'
  const put = (target, body) => request('/object/' + target, 'PUT', body)
  assert.equal((await put(path, photo)).status, 409)
  source.clear()
  assert.equal((await put(path, png)).status, 415)
  assert.equal((await put(path, photo)).status, 200)
  assert.equal((await put(path, photo)).status, 200)
  assert.equal((await put(path, Buffer.concat([photo, photo]))).status, 409)
  assert.equal((await put(original, photo)).status, 409)
  assert.equal((await put(original, png)).status, 200)
  assert.deepEqual(stored.get(original), png)
  assert.equal(receipts.get(original).p_source_id, null)
  assert.deepEqual(
    calls.filter(([op]) => op === 'write'),
    [
      ['write', path, 'image/webp'],
      ['write', original, 'image/png'],
    ],
  )
  assert.equal((await request('/object/' + original)).status, 404)
  assert.equal((await request('/media/' + original, 'GET', null, '')).status, 404)
})
