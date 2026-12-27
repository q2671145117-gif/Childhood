import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { registerHooks } from 'node:module'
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
const receipt = (value) => ({
  bytes: Buffer.byteLength(value),
  sha256: createHash('sha256').update(value).digest('hex'),
})
const displayBytes = 'display payload'
const originalBytes = 'original payload'
const photo = {
  bucket: 'cms-media',
  name: key + '/display.webp',
  oss: true,
  version,
  ...receipt(displayBytes),
}
const original = {
  bucket: 'childhood-originals',
  name: receipt(originalBytes).sha256,
  oss: true,
  version: null,
  ...receipt(originalBytes),
}
const old = {
  bucket: 'cms-media',
  name: key + '/ambient.webp',
  oss: false,
  version: lease,
  bytes: null,
  sha256: null,
}
const path = (file) => file.bucket + '/' + file.name

function setup(t, { configured = true, serverKey = 'sb_secret_test' } = {}) {
  const calls = []
  const state = {
    files: [photo, original, old],
    lease,
    stamp: selected.stamp,
    ready: true,
    unversioned: true,
    finished: false,
  }
  const storage = new Map([
    [path(photo), version],
    [path(old), old.version],
  ])
  const stored = new Map([
    [path(photo), displayBytes],
    [path(original), originalBytes],
  ])
  const secret = 'private ' + path(photo)
  const denied = (status) => Response.json({ error: secret }, { status })
  const oss = {
    destination,
    async unversioned(signal) {
      calls.push(['versioning'])
      if (state.onVersion) await state.onVersion(signal)
      if (state.forbidden || signal.aborted) throw Error(secret)
      return state.unversioned
    },
    async read(name, signal) {
      calls.push(['read', name])
      if (state.readDenied || signal.aborted) throw Error(secret)
      if (state.onRead) await state.onRead(signal)
      return stored.has(name) ? new Response(stored.get(name)).body : null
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
      if (state.storageStatus) return denied(state.storageStatus)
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
        args.p_stamp !== state.stamp ||
        args.p_updated_at !== selected.expected_updated_at ||
        args.p_id !== selected.id
      )
        return denied(409)
      // Simulate a fresh preview only when the next request omits its body.
      state.stamp = receipt(state.stamp).sha256
      return Response.json({ lease: state.lease, files: state.files })
    }
    if (rpc === 'childhood_trash_check') {
      if (state.leaseLost || args.p_id !== selected.id || args.p_lease !== state.lease) return denied(409)
      return Response.json(state.checkReply ?? { ok: true, storageClear: storage.size === 0 })
    }
    if (rpc === 'childhood_trash_finish') {
      state.finished =
        !state.finishDenied &&
        !storage.size &&
        !stored.size &&
        args.p_id === selected.id &&
        args.p_lease === state.lease
      return Response.json(state.finished)
    }
    return denied(404)
  })
  const handle = createHandler({ origin, serverKey, publicKey: 'public', oss: configured ? oss : null })
  const request = (body = { ...selected, stamp: state.stamp }, token = admin, method = 'POST', suffix = '') =>
    handle(
      new Request(origin + '/functions/v1/childhood-trash' + suffix, {
        method,
        headers: token ? { authorization: token, 'content-type': 'application/json' } : {},
        body: body === null ? undefined : JSON.stringify(body),
      }),
    )
  return { state, request, calls, storage, stored, handle }
}

async function failure(response, status) {
  assert.equal(response.status, status)
  assert.match(response.headers.get('cache-control'), /no-store/)
  const body = await response.json()
  assert.deepEqual(Object.keys(body), ['error'])
  assert.match(body.error, /[\u3400-\u9fff]/)
  assert.doesNotMatch(body.error, /private|cms-media|webp|sb_secret|signature/)
  return body.error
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

test('even valid JSON without end-of-stream is cancelled before any authorization or job', async (t) => {
  const { handle, calls } = setup(t)
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let cancelled = false
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(JSON.stringify(selected)))
    },
    cancel() {
      cancelled = true
    },
  })
  const result = handle(
    new Request(origin + '/functions/v1/childhood-trash', {
      method: 'POST',
      headers: { authorization: admin },
      body: stream,
      duplex: 'half',
    }),
  )
  t.mock.timers.tick(4001)
  await failure(await result, 408)
  assert.equal(cancelled, true)
  assert.deepEqual(calls, [])
})

test('a stalled version probe times out without a lease even if the transport ignores cancellation', async (t) => {
  const { state, request, calls } = setup(t)
  const controller = new AbortController()
  const clock = t.mock.method(AbortSignal, 'timeout', () => controller.signal)
  const trace = t.mock.method(console, 'info', () => {})
  let release
  state.onVersion = () =>
    new Promise((resolve) => {
      release = resolve
      controller.abort()
    })
  const response = await request({ preview: true })
  assert.match(await failure(response, 503), /存储空间版本超时/)
  assert.deepEqual(
    clock.mock.calls.map(({ arguments: args }) => args),
    [[16_000]],
  )
  release()
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(
    calls.map(([stage]) => stage),
    ['admin', 'versioning'],
  )
  const entries = trace.mock.calls.map((call) => call.arguments.join(' '))
  assert.equal(entries[0], 'trash-preview start')
  assert.match(entries[1], /^trash-preview bucket \d+ ms$/)
  assert.equal(entries.length, 2)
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
    { ...old, sha256: photo.sha256 },
    { ...old, bytes: 0 },
    { ...old, bucket: 'public' },
    { ...old, name: key + '/private.webp' },
    { ...old, name: key + '/x/thumb.webp' },
    { ...old, name: key + '/%2e%2e/thumb.webp' },
    { ...old, name: 'https://other.invalid/thumb.webp' },
    { ...original, bytes: 0 },
    { ...original, bytes: 1.1 },
    { ...original, bytes: 64 * 1024 ** 2 + 1 },
    { ...original, sha256: null },
    { ...original, sha256: photo.sha256 },
    { ...photo, name: key + '/thumb.webp', bytes: 20 * 1024 ** 2 + 1 },
    { ...photo, name: key + '/thumb.webp', sha256: 'a'.repeat(63) },
    { ...photo, name: key + '/film.mp4' },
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
  const claim = { p_id: selected.id, p_lease: lease }
  assert.deepEqual(calls.slice(3), [
    ['admin', admin, 'public'],
    ['childhood_trash_check', claim],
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
    ['admin', admin, 'public'],
    ['childhood_trash_check', claim],
    ['read', path(photo)],
    ['read', path(original)],
    ['versioning'],
    ['admin', admin, 'public'],
    ['childhood_trash_check', claim],
    ['oss', path(photo)],
    ['oss', path(original)],
    ['admin', admin, 'public'],
    ['childhood_trash_finish', claim],
  ])
  assert.equal(storage.size + stored.size, 0)
  assert.equal(state.finished, true)
})

test('interrupted operations resume only after reviewing again, skipping confirmed missing objects', async (t) => {
  const { state, request, calls, stored, storage } = setup(t)
  state.storageDenied = true
  await failure(await request(selected), 503)
  assert.equal(storage.size, 2)
  state.storageDenied = false
  await failure(await request(selected), 409)
  assert.equal(calls.filter(([name]) => name === 'storage').length, 1)
  state.storageInterrupted = true
  state.lease = crypto.randomUUID()
  await failure(await request(), 503)
  assert.equal(storage.size, 0)
  assert.equal(stored.size, 2)
  assert.ok(!calls.some(([name]) => name === 'read' || name === 'oss'))
  state.storageInterrupted = false
  state.ossDenied = true
  await failure(await request(), 503)
  assert.equal(stored.size, 2)
  state.ossDenied = false
  state.ossInterrupted = true
  await failure(await request(), 503)
  assert.equal(stored.size, 0)
  state.ossInterrupted = false
  assert.equal(state.finished, false)
  assert.ok(!calls.some(([op]) => op === 'childhood_trash_finish'))
  const completed = calls.length
  assert.deepEqual(await (await request()).json(), { ok: true, id: selected.id })
  assert.ok(!calls.slice(completed).some(([op]) => op === 'oss' || op === 'storage'))
  assert.equal(calls.filter(([name]) => name === 'storage').length, 2)
  assert.equal(state.finished, true)
})

test('Storage quota, rate limits and unconfirmed deletions preserve every OSS copy', async (t) => {
  const { state, request, calls, stored } = setup(t)
  for (const status of [402, 413, 429, 507]) {
    state.storageStatus = status
    assert.match(await failure(await request(), 503), /额度.*四分钟/)
  }
  state.storageStatus = null
  state.storageReply = []
  await failure(await request(), 503)
  assert.equal(stored.size, 2)
  assert.ok(!calls.some(([op]) => ['oss', 'read', 'childhood_trash_finish'].includes(op)))
})

test('a lost or malformed lease check stops before the first Storage operation', async (t) => {
  const { state, request, calls } = setup(t)
  state.leaseLost = true
  await failure(await request(), 503)
  state.leaseLost = false
  for (const reply of [
    true,
    { ok: true },
    { ok: true, storageClear: 'true' },
    { ok: false, storageClear: true },
  ]) {
    state.checkReply = reply
    await failure(await request(), 503)
  }
  assert.ok(!calls.some(([op]) => ['storage', 'oss', 'read', 'childhood_trash_finish'].includes(op)))
})

test('a changed key, incomplete stream, or unreadable object blocks the whole OSS batch', async (t) => {
  const { state, request, calls, stored } = setup(t)
  for (const content of [displayBytes.toUpperCase(), displayBytes.slice(1), displayBytes + '!']) {
    stored.set(path(photo), content)
    await failure(await request(), 503)
  }
  stored.set(path(photo), displayBytes)
  state.readDenied = true
  await failure(await request(), 503)
  assert.equal(stored.size, 2)
  assert.ok(!calls.some(([op]) => ['oss', 'childhood_trash_finish'].includes(op)))
})

test('after reading OSS, recheck administrator, lease and versioning before any removal', async (t) => {
  const { state, request, calls } = setup(t)
  for (const [name, value, status] of [
    ['revoked', true, 403],
    ['expired', true, 401],
    ['leaseLost', true, 503],
    ['unversioned', false, 503],
  ]) {
    state.onRead = async () => {
      state[name] = value
    }
    await failure(await request(), status)
    state[name] = !value
  }
  assert.ok(!calls.some(([op]) => ['oss', 'childhood_trash_finish'].includes(op)))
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
  assert.equal(calls.at(-1)[0], 'childhood_trash_check')
  assert.ok(!calls.some(([op]) => ['oss', 'read', 'childhood_trash_finish'].includes(op)))
  storage.clear()
  state.finishDenied = true
  await failure(await request(), 503)
  assert.equal(state.finished, false)
})

test('historical keys and private originals stay within concurrent and per-bucket limits', async (t) => {
  const { state, request, calls, storage, stored } = setup(t)
  let active = 0
  let peak = 0
  state.onRemove = async () => {
    peak = Math.max(peak, ++active)
    await Promise.resolve()
    active--
  }
  for (let i = 0; i < 51; i++) {
    const bytes = 'historic-' + i
    const file = { ...original, ...receipt(bytes), name: receipt(bytes).sha256, version: crypto.randomUUID() }
    storage.set(path(file), file.version)
    stored.set(path(file), bytes)
    state.files.push(file)
  }
  const thumb = { ...photo, name: lease + '/thumb.webp', version: null }
  state.files.push(thumb)
  stored.set(path(thumb), displayBytes)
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
  assert.equal(calls.filter(([name]) => name === 'storage').length, 1)
  assert.ok(!calls.some(([name]) => name === 'childhood_trash_finish'))
})

// Load the actual adapter without importing a remote package or using credentials.
function fakeSdk(t) {
  const source = [
    'export const mock = { calls: [], replies: [] }',
    'export class Client {',
    '  constructor(config) { mock.config = config }',
    '  async send(cmd, opts) {',
    '    mock.calls.push([cmd.constructor.name, cmd.input, opts.signal])',
    '    const reply = mock.replies.shift()',
    '    if (reply instanceof Error) throw reply',
    '    return reply',
    '  }',
    '}',
    'class Command { constructor(input) { this.input = input } }',
    'export class StaticCredentialsProvider {}',
    'export function createBrowserTransport() { return {} }',
    'export class GetBucketVersioning extends Command {}',
    'export class GetObject extends Command {}',
    'export class DeleteObject extends Command {}',
    'export class ServiceError extends Error {}',
    'export class OperationError extends Error { contains(fn) { return fn(this.cause) && this.cause } }',
  ].join('\n')
  const url = 'data:text/javascript,' + encodeURIComponent(source)
  const hooks = registerHooks({
    resolve(name, context, next) {
      if (['npm:@alicloud/oss-v2@0.1.0', 'npm:@alicloud/oss-v2@0.1.0/browser'].includes(name))
        return { shortCircuit: true, url }
      return next(name, context)
    },
  })
  t.after(() => hooks.deregister())
  return import(url)
}

test('only an explicit OSS NoSuchKey proves absence, including after a single DeleteObject', async (t) => {
  const { mock, OperationError, ServiceError } = await fakeSdk(t)
  const { trashBucket } = await import('../supabase/functions/childhood-trash/oss.ts')
  const serviceError = (code, statusCode = 404, headers = {}) =>
    new OperationError('test', { cause: Object.assign(new ServiceError(), { statusCode, code, headers }) })
  const signal = new AbortController().signal
  const bucket = 'fixture'
  const key = path(photo)
  const adapter = trashBucket('cn-hangzhou', bucket, 'id', 'secret')
  assert.equal(mock.config.retryMaxAttempts, 1)
  assert.equal(adapter.destination, 'fixture.oss-cn-hangzhou.aliyuncs.com')
  for (const invalid of [null, 'bad', [], { status: null }, { status: 'Enabled' }, { status: 'Suspended' }]) {
    mock.replies.push({ statusCode: 200, versioningConfiguration: invalid })
    assert.equal(await adapter.unversioned(signal), false)
  }
  mock.replies.push({ statusCode: 200, versioningConfiguration: {} })
  assert.equal(await adapter.unversioned(signal), true)
  for (const reply of [
    { statusCode: 404 },
    { statusCode: 200 },
    { statusCode: 206, body: new Response('short').body },
    serviceError('NoSuchBucket'),
    serviceError('AccessDenied', 403),
    serviceError('NoSuchKey', 503),
    serviceError('NoSuchKey', 404, { 'x-oss-delete-marker': 'true' }),
    serviceError('NoSuchKey', 404, { 'x-oss-version-id': version }),
  ]) {
    mock.replies.push(reply)
    await assert.rejects(adapter.read(key, signal))
  }
  const chunks = [displayBytes.slice(0, 2), displayBytes.slice(2)].map((s) => new TextEncoder().encode(s))
  let cancellations = 0
  const cursor = {
    read: async () => chunks.shift() ?? null,
    cancel: () => {
      cancellations++
    },
  }
  const sdkBody = { stream: () => cursor, cancel: cursor.cancel }
  mock.replies.push(serviceError('NoSuchKey'), { statusCode: 200, body: sdkBody })
  assert.equal(await adapter.read(key, signal), null)
  assert.equal(await new Response(await adapter.read(key, signal)).text(), displayBytes)
  assert.equal(cancellations, 0)
  chunks.push(new Uint8Array(4), new Uint8Array(5))
  mock.replies.push({ statusCode: 200, body: sdkBody })
  const stream = await adapter.read(key, signal)
  await stream.cancel()
  assert.equal(cancellations, 1)
  mock.replies.push({ statusCode: 200, versionId: 'versioned', body: sdkBody })
  await assert.rejects(adapter.read(key, signal))
  assert.equal(cancellations, 2)
  assert.deepEqual(mock.calls.at(-1), ['GetObject', { bucket, key }, signal])
  for (const reply of [
    { statusCode: 200 },
    { statusCode: 204, deleteMarker: true },
    { statusCode: 204, versionId: version },
    serviceError('AccessDenied', 403),
  ]) {
    mock.replies.push(reply)
    await assert.rejects(adapter.remove(key, signal))
    assert.deepEqual(mock.calls.at(-1), ['DeleteObject', { bucket, key }, signal])
  }
  mock.replies.push({ statusCode: 204 }, { statusCode: 206, body: new Response('x').body })
  await assert.rejects(adapter.remove(key, signal))
  mock.replies.push({ statusCode: 204 }, serviceError('NoSuchKey'))
  await adapter.remove(key, signal)
  assert.deepEqual(mock.calls.slice(-2), [
    ['DeleteObject', { bucket, key }, signal],
    ['GetObject', { bucket, key, range: 'bytes=0-0' }, signal],
  ])
  const last = mock.calls.length
  await assert.rejects(adapter.remove(key, AbortSignal.abort()))
  assert.equal(mock.calls.length, last)
})

test('the Edge entry point rejects reuse of either upload credential before claiming a job', async (t) => {
  const { mock } = await fakeSdk(t)
  const config = mock.config
  const env = {
    SUPABASE_URL: origin,
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: 'sb_secret_fixture' }),
    SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'public' }),
    PHOTO_OSS_REGION: 'cn-hangzhou',
    PHOTO_OSS_BUCKET: 'fixture',
    PHOTO_OSS_KEY_ID: 'upload-id',
    PHOTO_OSS_KEY_SECRET: 'upload-secret',
  }
  let handler
  const previous = globalThis.Deno
  globalThis.Deno = {
    env: { get: (name) => env[name] },
    serve: (worker) => {
      handler = worker
    },
  }
  t.after(() => {
    if (previous === undefined) delete globalThis.Deno
    else globalThis.Deno = previous
  })
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, { headers }) => {
    calls.push([url, headers.get('apikey'), headers.get('authorization')])
    return Response.json(true)
  })
  for (const [id, secret, uploadId = 'upload-id', uploadSecret = 'upload-secret'] of [
    ['upload-id', 'separate'],
    ['separate', 'upload-secret'],
    ['no-id', 'separate-secret', ''],
    ['no-secret', 'separate-secret', 'upload-id', ' '],
    ['missing-both', 'separate-secret', '', ''],
  ]) {
    env.PHOTO_OSS_KEY_ID = uploadId
    env.PHOTO_OSS_KEY_SECRET = uploadSecret
    env.PHOTO_TRASH_KEY_ID = id
    env.PHOTO_TRASH_KEY_SECRET = secret
    handler = null
    await import('../supabase/functions/childhood-trash/index.ts?credential=' + id)
    const req = new Request(origin + '/childhood-trash', {
      method: 'POST',
      headers: { authorization: admin },
      body: JSON.stringify(selected),
    })
    await failure(await handler(req), 503)
  }
  assert.equal(mock.config, config)
  assert.deepEqual(calls, Array(5).fill([origin + '/rest/v1/rpc/cms_is_admin', 'public', admin]))
})
