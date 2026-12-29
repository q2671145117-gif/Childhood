import { Failure, inspectVideo } from './format.ts'

type Options = {
  origin: string
  serverKey: string
  publicKey: string
  oss: {
    destination: string
    put: (key: string, bytes: Uint8Array, type: string) => Promise<Response>
    get: (key: string, range?: string) => Promise<Response>
  } | null
}

const limit = 15 * 1024 * 1024
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const prefix = 'cms-media/childhood-films/'
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, range, x-film-version',
  'Access-Control-Expose-Headers': 'Accept-Ranges, Content-Range, Content-Length',
  'Cache-Control': 'private, no-store, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

async function bodyBytes(req: Request) {
  const size = Number(req.headers.get('content-length'))
  if (!Number.isSafeInteger(size) || size < 0 || !req.body) throw new Failure(400)
  if (size > limit) throw new Failure(413)
  const data = new Uint8Array(size || limit)
  let length = 0
  for await (const chunk of req.body) {
    if (length + chunk.length > data.length) throw new Failure(413)
    data.set(chunk, length)
    length += chunk.length
  }
  if (!length || (size && length !== size)) throw new Failure(400)
  return data.subarray(0, length)
}

// Reject multipart or unsatisfiable ranges instead of asking OSS to fall
// back to a complete download. Support both suffix and open-ended seeks.
function interval(range: string | null, size: number) {
  if (range === null) return { start: 0, end: size - 1 }
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range)
  if (!match || (!match[1] && !match[2])) return null
  const a = Number(match[1]),
    b = Number(match[2])
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) return null
  const start = match[1] ? a : Math.max(0, size - b)
  const end = match[1] && match[2] ? Math.min(b, size - 1) : size - 1
  return start <= end ? { start, end } : null
}

async function verify(read: Response, bytes: Uint8Array) {
  if (read.status !== 200 || !read.body || Number(read.headers.get('Content-Length')) !== bytes.length) {
    await read.body?.cancel()
    throw new Failure(502)
  }
  let offset = 0
  for await (const chunk of read.body) {
    if (chunk.length > bytes.length - offset || chunk.some((value, index) => value !== bytes[offset + index]))
      throw new Failure(502)
    offset += chunk.length
  }
  if (offset !== bytes.length) throw new Failure(502)
}

export function createHandler({ origin, publicKey, serverKey, oss }: Options) {
  const service = new Headers({ apikey: serverKey, 'Content-Type': 'application/json' })
  if (!serverKey.startsWith('sb_secret_')) service.set('Authorization', 'Bearer ' + serverKey)
  async function rpc(name: string, args: object, user = service) {
    const res = await fetch(origin + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: user,
      body: JSON.stringify(args),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    })
    if (res.status !== 200) {
      const error = await res.json().catch(() => null)
      if (user !== service && (res.status === 401 || res.status === 403)) throw new Failure(res.status)
      throw new Failure(res.status === 409 || error?.code === '40001' ? 409 : 503)
    }
    return res.json()
  }
  async function admin(req: Request) {
    const authorization = req.headers.get('Authorization')
    if (!authorization || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) throw new Failure(401)
    const auth = new Headers({ authorization, apikey: publicKey, 'Content-Type': 'application/json' })
    if ((await rpc('cms_is_admin', {}, auth)) !== true) throw new Failure(403)
  }

  return async function handle(req: Request): Promise<Response> {
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
      const url = new URL(req.url)
      const path = url.pathname.replace(/^(?:\/functions\/v1)?\/childhood-film(?=\/)/, '')
      if (url.search) throw new Failure(404)
      if (!oss || !serverKey || !publicKey) throw new Failure(503)
      const p_destination = oss.destination
      if (path === '/upload' && req.method === 'POST') {
        await admin(req)
        const p_version = req.headers.get('x-film-version')
        if (!p_version || !uuid.test(p_version)) throw new Failure(400)
        const type = req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
        if (type !== 'video/mp4' && type !== 'video/webm') throw new Failure(415)
        const args = { p_destination, p_version }
        if ((await rpc('childhood_film_ready', args)) !== true) throw new Failure(409)
        const bytes = await bodyBytes(req)
        inspectVideo(bytes, type)
        const p_name = crypto.randomUUID() + (type === 'video/mp4' ? '.mp4' : '.webm')
        const key = prefix + p_name
        const write = await oss.put(key, bytes, type)
        await write.body?.cancel()
        if (write.status !== 200) throw new Failure(502)
        await verify(await oss.get(key), bytes)
        // A large upload can outlast a login. Confirm authorization and
        // compare the reviewed revision again before installing the draft.
        await admin(req)
        const state = await rpc('childhood_film_save', { ...args, p_name, p_bytes: bytes.length })
        if (state?.draft !== p_name || !uuid.test(state.version)) throw new Failure(502)
        return Response.json({ version: state.version, draft: p_name, live: state.live }, { headers })
      }

      const route = /^\/(preview|media)\/([a-f0-9-]+)\.(mp4|webm)$/.exec(path)
      if (!route || !uuid.test(route[2]) || !['GET', 'HEAD'].includes(req.method)) throw new Failure(404)
      const p_preview = route[1] === 'preview'
      if (p_preview) await admin(req)
      const p_name = route[2] + '.' + route[3]
      const size = await rpc('childhood_film_size', { p_destination, p_name, p_preview })
      if (!Number.isSafeInteger(size) || size <= 0 || size > limit) throw new Failure(404)
      const range = req.headers.get('Range')
      const part = interval(range, size)
      const out = new Headers(headers)
      out.set('Accept-Ranges', 'bytes')
      if (!part) {
        out.set('Content-Range', 'bytes */' + size)
        return new Response(null, { status: 416, headers: out })
      }
      const span = part.start + '-' + part.end
      const length = String(part.end - part.start + 1)
      const status = range ? 206 : 200
      out.set('Content-Type', 'video/' + route[3])
      out.set('Content-Length', length)
      if (range) out.set('Content-Range', 'bytes ' + span + '/' + size)
      if (req.method === 'HEAD') return new Response(null, { status, headers: out })
      const stream = await oss.get(prefix + p_name, range ? 'bytes=' + span : undefined)
      if (
        stream.status !== status ||
        !stream.body ||
        stream.headers.get('Content-Length') !== length ||
        stream.headers.get('Content-Range') !== out.get('Content-Range')
      ) {
        await stream.body?.cancel()
        throw new Failure(502)
      }
      return new Response(stream.body, { status, headers: out })
    } catch (error) {
      return new Response(null, { status: error instanceof Failure ? error.status : 503, headers })
    }
  }
}
