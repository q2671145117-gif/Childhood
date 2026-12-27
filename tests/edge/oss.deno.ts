// deno test --no-config --no-lock --node-modules-dir=none tests/edge/oss.deno.ts
// No network, environment or disk permissions. Use the release SDK and its
// actual XML parsing, request serialization and pull cursor with an in-memory wire.
import assert from 'node:assert/strict'
import process from 'node:process'

// The Node proxy agent imported by the SDK eagerly enumerates DEBUG options.
// Give the test modules an empty fixture instead of reading the host environment.
const isolated = async () => {
  const env = process.env
  try {
    process.env = {}
    const { trashBucket } = await import('../../supabase/functions/childhood-trash/oss.ts')
    const { filmBucket } = await import('../../supabase/functions/childhood-film/oss.ts')
    return { trashBucket, filmBucket }
  } finally {
    process.env = env
  }
}
const { trashBucket, filmBucket } = await isolated()

const region = 'cn-hangzhou'
const bucket = 'offline-sdk-fixture'
const destination = bucket + '.oss-' + region + '.aliyuncs.com'
const dual = bucket + '.' + region + '.oss.aliyuncs.com'
const signal = new AbortController().signal
const key = 'cms-media/11111111-2222-4333-8444-555555555555/display.webp'

Deno.test(
  'real OSS SDK signs the version probe and reads, cancels and checks absence on a fake wire',
  async () => {
    const api = trashBucket(region, bucket, 'fixture', 'unused')
    assert(api)
    const requests: string[] = []
    const missing = '<Error><Code>NoSuchKey</Code><Message>Gone</Message><RequestId>test</RequestId></Error>'
    const version = (tag = '') =>
      new Response('<VersioningConfiguration>' + tag + '</VersioningConfiguration>')
    const queue = [
      version('<Status>Enabled</Status>'),
      version('<Status>Suspended</Status>'),
      version(),
      new Response('synthetic picture'),
      new Response('cancel'),
      new Response(null, { status: 204 }),
      new Response(missing, { status: 404 }),
      new Response(missing, { status: 404, headers: { 'x-oss-delete-marker': 'true' } }),
      new Response('Not found', { status: 404 }),
      new Response('<Error><Code>AccessDenied</Code></Error>', { status: 403 }),
    ]
    const save = globalThis.fetch
    globalThis.fetch = (input, init) => {
      const request = new Request(input, init)
      const url = new URL(request.url)
      assert.equal(url.origin, 'https://' + dual)
      assert.equal(request.redirect, 'error')
      assert.equal(request.cache, 'no-store')
      assert.equal(request.headers.has('Authorization'), false)
      assert.equal(url.searchParams.get('x-oss-signature-version'), 'OSS4-HMAC-SHA256')
      assert.equal(url.searchParams.get('x-oss-expires'), '60')
      assert(url.searchParams.has('x-oss-signature'))
      if (url.searchParams.has('versioning')) assert.equal(url.pathname, '/')
      else assert.equal(url.pathname, '/' + key)
      requests.push(request.method + ' ' + (request.headers.get('Range') ?? ''))
      const next = queue.shift()
      assert(next)
      return Promise.resolve(next)
    }
    try {
      assert.equal(await api.unversioned(signal), false)
      assert.equal(await api.unversioned(signal), false)
      assert.equal(await api.unversioned(signal), true)
      assert.equal(await new Response(await api.read(key, signal)).text(), 'synthetic picture')
      await (await api.read(key, signal))!.cancel()
      await api.remove(key, signal)
      assert.deepEqual(requests.slice(-2), ['DELETE ', 'GET bytes=0-0'])
      for (let i = 0; i < 3; i++) await assert.rejects(api.read(key, signal))
      assert.equal(queue.length, 0)
      assert.equal(requests.length, 10)
    } finally {
      globalThis.fetch = save
    }
  },
)

Deno.test(
  'trash scope is fixed and a malformed, oversized or forbidden reply cannot enable deletion',
  async () => {
    const api = trashBucket(region, bucket, 'fixture', 'unused')
    assert(api)
    const save = globalThis.fetch
    const queue = [
      new Response('<VersioningConfiguration xmlns="http://doc.oss-cn-hangzhou.aliyuncs.com"/>'),
      new Response('<Other/>'),
      new Response('<VersioningConfiguration>' + ' '.repeat(65536) + '</VersioningConfiguration>'),
      new Response('<Error><Code>AccessDenied</Code></Error>', { status: 403 }),
      new Response('blocked', { status: 302 }),
    ]
    const seen: string[] = []
    globalThis.fetch = (input, init) => {
      const req = new Request(input, init)
      seen.push(req.method)
      assert.equal(req.redirect, 'error')
      const response = queue.shift()
      assert(response)
      return Promise.resolve(response)
    }
    try {
      for (const blocked of ['cms-media/childhood-films/movie.mp4', 'private/raw.jpg', key + '.bak']) {
        await assert.rejects(api.remove(blocked, signal))
        await assert.rejects(api.read(blocked, signal))
      }
      assert.equal(seen.length, 0)
      assert.equal(await api.unversioned(signal), true)
      for (let i = 0; i < 4; i++) await assert.rejects(api.unversioned(signal))
      assert.deepEqual(seen, Array(5).fill('GET'))
    } finally {
      globalThis.fetch = save
    }
  },
)

Deno.test('only a version timeout can switch routes, scoped to one request, never retry DELETE', async () => {
  const api = trashBucket(region, bucket, 'fixture', 'unused')
  assert(api)
  assert.equal(api.destination, destination)
  const old = globalThis.fetch
  const timeout = AbortSignal.timeout
  const gate = new AbortController()
  const trace: string[] = []
  const first = new AbortController()
  AbortSignal.timeout = () => gate.signal
  globalThis.fetch = (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    trace.push(request.method + ' ' + url.hostname)
    if (trace.length === 1) {
      gate.abort()
      assert(request.signal.aborted)
      return Promise.reject(request.signal.reason)
    }
    if (request.method === 'DELETE') return Promise.reject(new TypeError('lost response'))
    return Promise.resolve(
      new Response(url.searchParams.has('versioning') ? '<VersioningConfiguration/>' : 'photo'),
    )
  }
  try {
    assert.equal(await api.unversioned(first.signal), true)
    AbortSignal.timeout = timeout
    assert.equal(await new Response(await api.read(key, first.signal)).text(), 'photo')
    await assert.rejects(api.remove(key, first.signal))
    assert.equal(await api.unversioned(signal), true)
    assert.deepEqual(trace, [
      'GET ' + dual,
      'GET ' + destination,
      'GET ' + destination,
      'DELETE ' + destination,
      'GET ' + dual,
    ])
    await assert.rejects(api.unversioned(AbortSignal.abort()))
    assert.equal(trace.length, 5)
  } finally {
    globalThis.fetch = old
    AbortSignal.timeout = timeout
  }
})

Deno.test('real OSS SDK signs a private non-overwriting movie upload and a byte range', async () => {
  const api = filmBucket(region, bucket, 'fixture', 'unused')
  assert(api)
  const video = 'cms-media/childhood-films/11111111-2222-4333-8444-555555555555.webm'
  const bytes = Uint8Array.of(1, 2, 3)
  const methods: string[] = []
  const save = globalThis.fetch
  globalThis.fetch = (input, init) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    assert.equal(url.origin, 'https://' + destination)
    assert.equal(url.pathname, '/' + video)
    assert(url.searchParams.has('x-oss-signature'))
    assert.equal(request.redirect, 'error')
    methods.push(request.method)
    if (request.method === 'PUT') {
      assert.equal(request.headers.get('x-oss-forbid-overwrite'), 'true')
      assert.equal(request.headers.get('content-type'), 'video/webm')
      assert.equal(request.headers.get('cache-control'), 'private, no-store')
      return Promise.resolve(new Response(null, { status: 200 }))
    }
    assert.equal(request.headers.get('range'), 'bytes=1-2')
    return Promise.resolve(new Response(bytes.slice(1), { status: 206 }))
  }
  try {
    assert.equal((await api.put(video, bytes, 'video/webm')).status, 200)
    assert.deepEqual(new Uint8Array(await (await api.get(video, 'bytes=1-2')).arrayBuffer()), bytes.slice(1))
    assert.deepEqual(methods, ['PUT', 'GET'])
  } finally {
    globalThis.fetch = save
  }
})
