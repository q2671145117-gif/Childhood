import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHandler } from '../supabase/functions/childhood-trash/handler.ts'

const origin = 'https://archive.example.invalid'
const destination = 'bucket.example.invalid'
const admin = 'Bearer header.admin.signature'
const selected = {
  id: 'local-9-8-7-6',
  expected_updated_at: '2026-12-24T08:35:42.001023+00:00',
  stamp: 'a'.repeat(64),
  confirm: true,
}
const lease = 'ad0cd95a-cf68-4e2e-bd28-5fa772ad6cac'
const version = 'd07da110-2001-4bf2-b63c-1b8e5a496145'
const key = 'de723dc6-6239-4014-bf99-9db8836f1d73'
const photo = { bucket: 'cms-media', name: key + '/display.webp', oss: true, version }
const original = { bucket: 'childhood-originals', name: 'c'.repeat(64), oss: true, version: null }
const old = { bucket: 'cms-media', name: key + '/ambient.webp', oss: false, version: lease }
const path = (file) => file.bucket + '/' + file.name

function setup(t, { configured = true, serverKey = 'sb_secret_test' } = {}) {
  const calls = []
  const state = { files: [photo, original, old], lease, ready: true, unversioned: true, finished: false }
  const storage = new Map([
    [path(photo), version],
    [path(old), old.version],
  ])
  const stored = new Set([path(photo), path(original)])
  const secret = 'private ' + path(photo)
  const denied = (status) => Response.json({ error: secret }, { status })
  const oss = {
    destination,
    async unversioned(signal) {
      calls.push(['versioning'])
      if (state.forbidden || signal.aborted) throw Error(secret)
      return state.unversioned
    },
    async remove(name, signal) {
      calls.push(['oss', name])
      if (state.ossDenied || signal.aborted) throw Error(secret)
      if (state.onRemove) await state.onRemove(signal)
      stored.delete(name)
      if (state.ossInterrupted) throw Error(secret)
    },
  }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { method, headers, body, signal, redirect } = options
    const args = JSON.parse(body)
    const route = url.slice(origin.length)
    const auth = headers.get('authorization')
    const apikey = headers.get('apikey')
    if (redirect !== 'error' || !url.startsWith(origin) || signal.aborted) return denied(500)
    if (route === '/rest/v1/rpc/cms_is_admin') {
      calls.push(['admin', auth, apikey])
      if (method !== 'POST' || apikey !== 'public' || state.expired) return denied(401)
      return Response.json(auth === admin && !state.revoked)
    }
    const serviceAuth = serverKey.startsWith('sb_secret_') ? null : 'Bearer ' + serverKey
    if (apikey !== serverKey || auth !== serviceAuth) return denied(403)
    if (route.startsWith('/storage/v1/object/')) {
      const bucket = route.split('/').at(-1)
      calls.push(['storage', bucket, args])
      if (method !== 'DELETE' || state.storageDenied) return denied(403)
      if (state.storageReply) return Response.json(state.storageReply)
      const deleted = []
      for (const { path: name, versionId } of args.prefixes) {
        const target = bucket + '/' + name
        if (!versionId || storage.get(target) !== versionId) continue
        storage.delete(target)
        deleted.push({ name, version: versionId })
      }
      if (state.storageInterrupted) throw Error(secret)
      return Response.json(deleted)
    }
    const rpc = route.split('/').at(-1)
    calls.push([rpc, args])
    if (method !== 'POST' || !route.startsWith('/rest/v1/rpc/')) return denied(404)
    if (rpc === 'childhood_trash_ready')
      return Response.json(state.ready && args.p_destination === destination)
    if (rpc === 'childhood_trash_begin') {
      if (
        state.busy ||
        args.p_destination !== destination ||
        args.p_stamp !== selected.stamp ||
        args.p_updated_at !== selected.expected_updated_at ||
        args.p_id !== selected.id
      )
        return denied(409)
      return Response.json({ lease: state.lease, files: state.files })
    }
    if (rpc === 'childhood_trash_finish') {
      state.finished =
        !state.finishDenied && !storage.size && args.p_id === selected.id && args.p_lease === lease
      return Response.json(state.finished)
    }
    return denied(404)
  })
  const handle = createHandler({ origin, serverKey, publicKey: 'public', oss: configured ? oss : null })
  const request = (body = selected, token = admin, method = 'POST', suffix = '') =>
    handle(
      new Request(origin + '/functions/v1/childhood-trash' + suffix, {
        method,
        headers: token ? { authorization: token, 'content-type': 'application/json' } : {},
        body: body === null ? undefined : JSON.stringify(body),
      }),
    )
  return { state, request, calls, storage, stored }
}

async function failure(response, status) {
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control'), /no-store/)
  const body = await response.json()
  assert.deepEqual(Object.keys(body), ['error'])
  assert.match(body.error, /[\u3400-\u9fff]/)
  assert.doesNotMatch(body.error, /private|cms-media|webp|sb_secret|signature/)
}

test('preflight is inert, and admin checks use only caller credentials before any privileged call', async (t) => {
  const { state, request, calls } = setup(t)
  assert.equal((await request(null, '', 'OPTIONS')).status, 204)
  await failure(await request(null, admin, 'GET'), 405)
  await failure(await request(selected, admin, 'DELETE'), 405)
  await failure(await request(selected, admin, 'POST', '/cms-media'), 404)
  await failure(await request(selected, admin, 'POST', '?prefix=other'), 404)
  for (const token of ['', 'Basic test', 'Bearer sb_secret_test'])
    await failure(await request(selected, token), 401)
  assert.deepEqual(calls, [])
  const visitor = 'Bearer header.visitor.signature'
  await failure(await request(selected, visitor), 403)
  await failure(await request({ preview: true }, visitor), 403)
  state.revoked = true
  await failure(await request(), 403)
  state.expired = true
  await failure(await request(), 401)
  assert.deepEqual(
    calls,
    [visitor, visitor, admin, admin].map((auth) => ['admin', auth, 'public']),
  )
})

test('authenticated readiness checks the destination without claiming a job or deleting', async (t) => {
  const { request, state, calls } = setup(t, { serverKey: 'legacy.service.jwt' })
  assert.deepEqual(await (await request({ preview: true })).json(), { ready: true })
  state.ready = false
  await failure(await request({ preview: true }), 503)
  assert.deepEqual(
    calls,
    Array(2)
      .fill([
        ['admin', admin, 'public'],
        ['versioning'],
        ['childhood_trash_ready', { p_destination: destination }],
      ])
      .flat(),
  )
})

test('absent delete credentials fail closed before claiming', async (t) => {
  const { request, calls } = setup(t, { configured: false })
  await failure(await request({ preview: true }), 503)
  await failure(await request(), 503)
  assert.deepEqual(calls, Array(2).fill(['admin', admin, 'public']))
})

test('bucket versioning or missing grants prevent a claim even for a confirmed request', async (t) => {
  const { state, request, calls } = setup(t)
  state.unversioned = false
  await failure(await request(), 503)
  state.forbidden = true
  await failure(await request(), 503)
  assert.deepEqual(
    calls.map(([name]) => name),
    ['admin', 'versioning', 'admin', 'versioning'],
  )
})

test('accepts exactly one explicit confirmation and no client-chosen paths, destinations or leases', async (t) => {
  const { request, calls } = setup(t)
  for (const change of [
    { id: '' },
    { id: '../other' },
    { id: 'x'.repeat(101) },
    { id: [selected.id] },
    { expected_updated_at: 'now' },
    { expected_updated_at: '2026-02-30T00:00:00Z' },
    { expected_updated_at: '2026-02-02T00:00:00' },
    { expected_updated_at: undefined },
    { stamp: 'A'.repeat(64) },
    { stamp: 'a'.repeat(63) },
    { stamp: [selected.stamp] },
    { confirm: 'true' },
    { confirm: false },
    { confirm: undefined },
    { preview: true },
    { path: path(photo) },
    { destination },
    { files: [photo] },
    { lease },
  ])
    await failure(await request({ ...selected, ...change }), 400)
  for (const invalid of [null, [selected], { preview: true, id: selected.id }, 'x'.repeat(1025)])
    await failure(await request(invalid), 400)
  assert.deepEqual(calls, [])
})

test('the claim binds ID, reviewed microseconds, stamp and destination, rejecting a stale or busy job', async (t) => {
  const { request, state, calls } = setup(t)
  await failure(await request({ ...selected, stamp: 'b'.repeat(64) }), 409)
  await failure(await request({ ...selected, expected_updated_at: '2026-12-24T08:35:42.001+00:00' }), 409)
  state.busy = true
  await failure(await request(), 409)
  assert.deepEqual(calls.at(-1), [
    'childhood_trash_begin',
    {
      p_id: selected.id,
      p_updated_at: selected.expected_updated_at,
      p_stamp: selected.stamp,
      p_destination: destination,
    },
  ])
  assert.ok(calls.every(([name]) => ['admin', 'versioning', 'childhood_trash_begin'].includes(name)))
})

test('a malformed lease or any invalid file stops the whole manifest before deletion', async (t) => {
  const { state, request, calls } = setup(t)
  state.lease = 'wrong'
  await failure(await request(), 502)
  state.lease = lease
  state.files = []
  await failure(await request(), 502)
  for (const invalid of [
    null,
    photo,
    { ...old, version: null },
    { ...old, version: 'latest' },
    { ...old, version: undefined },
    { ...old, oss: 'false' },
    { ...old, bucket: 'public' },
    { ...old, name: key + '/private.webp' },
    { ...old, name: key + '/x/thumb.webp' },
    { ...old, name: key + '/%2e%2e/thumb.webp' },
    { ...old, name: 'https://other.invalid/thumb.webp' },
    { ...original, name: 'A'.repeat(64) },
    { ...original, name: original.name + '.jpg' },
    { ...original, name: [original.name] },
  ]) {
    state.files = [photo, invalid]
    await failure(await request(), 502)
  }
  assert.ok(calls.every(([name]) => ['admin', 'versioning', 'childhood_trash_begin'].includes(name)))
})

test('only selected OSS keys and exact Storage versions go out and only the same lease can finish', async (t) => {
  const { state, request, calls, storage, stored } = setup(t)
  const result = await request()
  assert.equal(result.status, 200)
  assert.deepEqual(await result.json(), { ok: true, id: selected.id })
  assert.deepEqual(calls.slice(3), [
    ['oss', path(photo)],
    ['oss', path(original)],
    [
      'storage',
      'cms-media',
      {
        prefixes: [
          { path: photo.name, versionId: version },
          { path: old.name, versionId: old.version },
        ],
      },
    ],
    ['childhood_trash_finish', { p_id: selected.id, p_lease: lease }],
  ])
  assert.equal(storage.size + stored.size, 0)
  assert.equal(state.finished, true)
})

test('interrupted OSS and Storage deletion resume from the same manifest, including an empty retry reply', async (t) => {
  const { state, request, calls, stored, storage } = setup(t)
  state.ossDenied = true
  await failure(await request(), 503)
  assert.equal(stored.size, 2)
  state.ossDenied = false
  state.ossInterrupted = true
  await failure(await request(), 503)
  assert.equal(stored.size, 0)
  assert.equal(storage.size, 2)
  state.ossInterrupted = false
  state.storageDenied = true
  await failure(await request(), 503)
  state.storageDenied = false
  state.storageInterrupted = true
  await failure(await request(), 503)
  assert.equal(storage.size, 0)
  assert.equal(state.finished, false)
  assert.ok(!calls.some(([op]) => op === 'childhood_trash_finish'))
  state.storageInterrupted = false
  assert.deepEqual(await (await request()).json(), { ok: true, id: selected.id })
  assert.equal(state.finished, true)
})

test('a mismatched Storage response, newer version, or failed finish cannot report success', async (t) => {
  const { state, request, calls, storage } = setup(t)
  for (const reply of [
    { error: 'private' },
    [{ name: 'other' }],
    [{ name: photo.name, version: lease }],
    [{ name: photo.name, bucket_id: 'other' }],
    [{ name: photo.name }, { name: photo.name }],
  ]) {
    state.storageReply = reply
    await failure(await request(), 503)
    assert.equal(calls.at(-1)[0], 'storage')
  }
  state.storageReply = null
  storage.set(path(photo), 'newer')
  await failure(await request(), 503)
  assert.equal(storage.get(path(photo)), 'newer')
  assert.equal(calls.at(-1)[0], 'childhood_trash_finish')
  storage.clear()
  state.finishDenied = true
  await failure(await request(), 503)
  assert.equal(state.finished, false)
})

test('historical keys and private originals stay within concurrent and per-bucket limits', async (t) => {
  const { state, request, calls, storage } = setup(t)
  let active = 0
  let peak = 0
  state.onRemove = async () => {
    peak = Math.max(peak, ++active)
    await Promise.resolve()
    active--
  }
  for (let i = 0; i < 51; i++) {
    const hash = i.toString(16).padStart(64, '0')
    const file = { ...original, name: hash, version: crypto.randomUUID() }
    storage.set(path(file), file.version)
    state.files.push(file)
  }
  state.files.push({ ...photo, name: lease + '/thumb.webp', version: null })
  assert.deepEqual(await (await request()).json(), { ok: true, id: selected.id })
  assert.ok(peak > 0 && peak <= 4)
  assert.equal(calls.filter(([action]) => action === 'oss').length, 54)
  assert.deepEqual(
    calls
      .filter(([action]) => action === 'storage')
      .map(([, bucket, body]) => [bucket, body.prefixes.length]),
    [
      ['cms-media', 2],
      ['childhood-originals', 50],
      ['childhood-originals', 1],
    ],
  )
  assert.equal(storage.size, 0)
})

test('the shared timeout prevents additional batches and finish under an expired deadline', async (t) => {
  const { state, request, calls } = setup(t)
  const controller = new AbortController()
  const timeout = t.mock.method(AbortSignal, 'timeout', () => controller.signal)
  state.onRemove = async () => controller.abort()
  await failure(await request(), 503)
  assert.deepEqual(
    timeout.mock.calls.map(({ arguments: args }) => args),
    [[100_000]],
  )
  assert.ok(!calls.some(([name]) => name === 'storage' || name === 'childhood_trash_finish'))
})
