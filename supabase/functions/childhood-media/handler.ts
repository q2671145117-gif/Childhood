import { createHash } from 'node:crypto'

type Options = {
  origin: string
  serverKey: string
  publicKey: string
  oss: {
    destination: string
    request: (path: string, body?: Uint8Array, type?: string) => Promise<Response>
  }
}

type Location = {
  mode: 'supabase' | 'copy' | 'oss'
  target: boolean
  sha256: string | null
  bytes: number | null
  sourceId: string | null
  sourceBytes: number | null
  updated: string | null
  verified: boolean | null
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const webp = /^(display|medium|thumb|focus|ambient)\.webp$/
const original = /^[0-9a-f]{64}$/
const maxMedia = 20 * 1024 * 1024
const maxOriginal = 64 * 1024 * 1024
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, PUT, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Cache-Control': 'private, no-store, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

function valid(bucket: string, name: string) {
  if (bucket === 'childhood-originals') return original.test(name)
  const parts = name.split('/')
  return bucket === 'cms-media' && parts.length === 2 && uuid.test(parts[0]) && webp.test(parts[1])
}

function json(value: unknown) {
  return Response.json(value, { headers })
}

// An authenticated upload can identify the failing action, but never
// relays a signed URL, object path, OSS headers, error text or status body.
type Phase = 'write' | 'read'
type Hint = Phase | `${Phase}-denied` | `${Phase}-rejected` | `${Phase}-limited`
class Failure extends Error {
  readonly status: number
  readonly hint?: Hint
  constructor(status: number, hint?: Hint) {
    super('照片存储操作失败')
    this.status = status
    this.hint = hint
  }
}

function storageFailure(phase: Phase, status: number) {
  if (status === 401 || status === 403) return new Failure(502, `${phase}-denied`)
  if (status === 429) return new Failure(502, `${phase}-limited`)
  if (status >= 400 && status < 500 && status !== 408) return new Failure(502, `${phase}-rejected`)
  return new Failure(502, phase)
}

async function bytesFrom(input: Request | Response, max: number) {
  const size = Number(input.headers.get('content-length'))
  if (size > max) throw new Failure(413)
  if (!input.body) throw new Failure(400)
  const reader = input.body.getReader()
  const bytes = new Uint8Array(size || max)
  let offset = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (offset + value.length > bytes.byteLength) throw new Failure(413)
      bytes.set(value, offset)
      offset += value.length
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  if (!offset || (size && size !== offset)) throw new Failure(400)
  return bytes.subarray(0, offset)
}

function imageType(bytes: Uint8Array) {
  const tag = new TextDecoder().decode(bytes.subarray(0, 12))
  if (tag.startsWith('RIFF') && tag.endsWith('WEBP')) return 'image/webp'
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg'
  if (bytes[0] === 137 && tag.slice(1, 4) === 'PNG') return 'image/png'
  throw new Failure(415)
}

// Compare actual bytes, not ETags (multipart uploads and storage encryption
// need not use the same ETag). Bound the memory used by the read-back.
async function verify(response: Response, length: number, sha256: string) {
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel()
    throw storageFailure('read', response.status)
  }
  const hash = createHash('sha256')
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > length) throw new Failure(409)
    hash.update(chunk)
  }
  if (size !== length || hash.digest('hex') !== sha256) throw new Failure(409)
}

export function createHandler({ origin, serverKey, publicKey, oss }: Options) {
  const { destination } = oss
  const service = new Headers({ apikey: serverKey })
  if (!serverKey.startsWith('sb_secret_')) service.set('Authorization', 'Bearer ' + serverKey)

  async function rpc<T>(name: string, args: object, auth = service): Promise<T> {
    const h = new Headers(auth)
    h.set('Content-Type', 'application/json')
    const res = await fetch(origin + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: h,
      body: JSON.stringify(args),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    })
    if (!res.ok) {
      await res.body?.cancel()
      throw new Failure(res.status === 401 || res.status === 403 ? res.status : 503)
    }
    const text = await res.text()
    return JSON.parse(text || 'null') as T
  }

  async function admin(req: Request) {
    const authorization = req.headers.get('authorization')
    if (!authorization?.startsWith('Bearer ')) throw new Failure(401)
    const user = new Headers({ authorization, apikey: publicKey })
    if ((await rpc('cms_is_admin', {}, user)) !== true) throw new Failure(403)
  }
  const locate = (bucket: string, name: string) =>
    rpc<Location>('childhood_oss_lookup', {
      p_bucket: bucket,
      p_name: name,
      p_destination: destination,
    })
  function previous(path: string) {
    return fetch(origin + '/storage/v1/object/' + path, {
      headers: service,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(55000),
    })
  }

  async function serve(name: string, head: boolean, download = false) {
    const path = 'cms-media/' + name
    const file = await locate('cms-media', name)
    let asset: Response | undefined
    if (file.sha256 && file.target && (file.verified || !file.sourceId)) {
      try {
        const result = await oss.request(path)
        const length = result.headers.get('Content-Length')
        if (result.status === 200 && (!length || Number(length) === file.bytes)) asset = result
        else await result.body?.cancel()
      } catch {
        /* Only the authorized, identical legacy path can be used below. */
      }
    }
    if (!asset) {
      if (!file.sourceId) throw new Failure(file.sha256 ? 503 : 404)
      asset = await previous(path)
    }
    if (asset.status !== 200) {
      await asset.body?.cancel()
      throw new Failure(503)
    }
    if (head) await asset.body?.cancel()
    return new Response(head ? null : asset.body, {
      headers: {
        ...headers,
        'Content-Type': 'image/webp',
        ...(download && {
          'Content-Disposition': 'attachment; filename="childhood-' + name.split('/')[0] + '.webp"',
        }),
      },
    })
  }

  // The only sources are the user's immutable upload and an existing private
  // Storage object. No client-selected URLs, deletes or public bucket reads.
  async function store(bucket: string, name: string, upload?: Request) {
    if (!valid(bucket, name)) throw new Failure(400)
    const file = await locate(bucket, name)
    if (!file.target || file.mode === 'supabase' || (upload && file.mode !== 'oss')) throw new Failure(409)
    if (!upload && !file.sourceId) throw new Failure(404)
    if (!upload && file.verified) return json({ verified: true })
    const path = bucket + '/' + name
    const input = upload ?? (await previous(path))
    if (input instanceof Response && input.status !== 200) {
      await input.body?.cancel()
      throw new Failure(502)
    }
    const media = bucket === 'cms-media'
    const bytes = await bytesFrom(input, media ? maxMedia : maxOriginal)
    const type = imageType(bytes)
    if (media && type !== 'image/webp') throw new Failure(415)
    const digest = createHash('sha256').update(bytes).digest('hex')
    if (!media && name !== digest) throw new Failure(409)
    if (file.sha256 && file.sha256 !== digest) throw new Failure(409)
    if (upload && file.sourceId && !file.verified) throw new Failure(409)
    if (!upload && file.sourceBytes !== bytes.length) throw new Failure(409)
    if (!file.sha256) {
      const write = await oss.request(path, bytes, type).catch(() => {
        throw new Failure(503, 'write')
      })
      await write.body?.cancel()
      // A lost response or concurrent copy may have created the object.
      if (write.status !== 200 && write.status !== 409) throw storageFailure('write', write.status)
    }
    try {
      await verify(await oss.request(path), bytes.byteLength, digest)
    } catch (error) {
      if (error instanceof Failure) throw error
      throw new Failure(503, 'read')
    }
    if (!file.sha256 || !upload) {
      await rpc('childhood_oss_confirm', {
        p_bucket: bucket,
        p_name: name,
        p_destination: destination,
        p_bytes: bytes.length,
        p_sha256: digest,
        p_source_id: file.sourceId,
        p_source_updated: file.updated,
      })
    }
    return json({ verified: true })
  }

  return async function handle(req: Request): Promise<Response> {
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
      const url = new URL(req.url)
      const path = url.pathname.replace(/^(?:\/functions\/v1)?\/childhood-media(?=\/)/, '')
      // Prove the function booted behind the public gateway, without
      // accessing the database, storage or any information about a user.
      if (path === '/health' && req.method === 'GET')
        return json({ service: 'childhood-media', status: 'ok' })
      const publicFile = /^\/media\/([^/]+)\/([^/]+)$/.exec(path)
      if (publicFile) {
        const [, key, variant] = publicFile
        const download = url.searchParams.get('download') === '1'
        if (
          !['GET', 'HEAD'].includes(req.method) ||
          !uuid.test(key) ||
          !webp.test(variant) ||
          (download && variant !== 'display.webp') ||
          (await rpc('cms_media_is_live', { p_media_key: key, p_download: download })) !== true
        )
          throw new Failure(404)
        return await serve(key + '/' + variant, req.method === 'HEAD', download)
      }
      await admin(req)
      if (path === '/inventory' && req.method === 'GET') {
        const after = url.searchParams.get('after')
        if (after && !uuid.test(after)) throw new Failure(400)
        return json(
          await rpc('childhood_oss_inventory', { p_after: after || null, p_destination: destination }),
        )
      }
      if (path === '/copy' && req.method === 'POST') {
        const input = await bytesFrom(req, 1024)
        let body
        try {
          body = JSON.parse(new TextDecoder().decode(input))
        } catch {
          throw new Failure(400)
        }
        if (typeof body?.bucket !== 'string' || typeof body.name !== 'string') throw new Failure(400)
        return await store(body.bucket, body.name)
      }
      const list = /^\/list\/([^/]+)$/.exec(path)
      if (list && uuid.test(list[1]) && req.method === 'GET') {
        return json(await rpc('childhood_oss_list', { p_key: list[1], p_destination: destination }))
      }
      const object = /^\/object\/([^/]+)\/(.+)$/.exec(path)
      if (object && valid(object[1], object[2])) {
        if (req.method === 'PUT') return await store(object[1], object[2], req)
        if (req.method === 'GET' && object[1] === 'cms-media') return await serve(object[2], false)
      }
      throw new Failure(404)
    } catch (err) {
      if (req.method === 'PUT' && err instanceof Failure && err.hint)
        return new Response(null, {
          status: err.status,
          headers: {
            ...headers,
            'Access-Control-Expose-Headers': 'X-Childhood-Media',
            'X-Childhood-Media': err.hint,
          },
        })
      return new Response(null, { status: err instanceof Failure ? err.status : 503, headers })
    }
  }
}
