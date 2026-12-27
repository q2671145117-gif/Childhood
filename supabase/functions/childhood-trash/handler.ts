import { createHash } from 'node:crypto'

type Options = {
  origin: string
  serverKey: string
  publicKey: string
  oss: {
    destination: string
    unversioned: (signal: AbortSignal) => Promise<boolean>
    read: (key: string, signal: AbortSignal) => Promise<ReadableStream<Uint8Array> | null>
    remove: (key: string, signal: AbortSignal) => Promise<void>
  } | null
}

type Entry = {
  bucket: 'cms-media' | 'childhood-originals'
  name: string
  oss: boolean
  version: string | null
  bytes: number | null
  sha256: string | null
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const digest = /^[0-9a-f]{64}$/
const variant = /^(display|medium|thumb|focus|ambient)\.webp$/
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Cache-Control': 'private, no-store',
  'CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
}

class Failure extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function validTime(value: unknown) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,6})?(Z|[+-]\d\d:\d\d)$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    return false
  const day = value.slice(0, 10)
  return !day.startsWith('0000') && new Date(day).toISOString().startsWith(day)
}

async function selection(req: Request) {
  const invalid = new Failure(400, '请重新核对并确认一张回收站照片。')
  if (!req.body || Number(req.headers.get('content-length')) > 1024) throw invalid
  const bytes = new Uint8Array(1024)
  let size = 0
  const reader = req.body.getReader()
  let timedOut = false
  let complete = false
  const timer = setTimeout(() => {
    timedOut = true
    void reader.cancel().catch(() => {})
  }, 4000)
  try {
    for (;;) {
      const { value: chunk, done } = await reader.read()
      if (timedOut) throw invalid
      if (done) {
        complete = true
        break
      }
      if (size + chunk.length > bytes.length) throw invalid
      bytes.set(chunk, size)
      size += chunk.length
    }
    const body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
    if (body?.preview === true && Object.keys(body).length === 1) return null
    const { id, expected_updated_at, stamp, confirm } = body
    if (
      Object.keys(body).length !== 4 ||
      confirm !== true ||
      typeof id !== 'string' ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(id) ||
      !validTime(expected_updated_at) ||
      typeof stamp !== 'string' ||
      !digest.test(stamp)
    )
      throw invalid
    // Keep PostgreSQL's original microseconds when comparing the reviewed row.
    return { p_id: id, p_updated_at: expected_updated_at, p_stamp: stamp }
  } catch {
    if (timedOut) throw new Failure(408, '核对请求未完整到达，请取消后重试。')
    throw invalid
  } finally {
    clearTimeout(timer)
    if (!complete && !timedOut) void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

// The browser shares 30 seconds between the SQL preview and the Edge call.
// Stop waiting even if an upstream response ignores cancellation. This wrapper
// is exclusively for read-only checks, never a job claim, mutation or retry.
async function previewRead<T>(signal: AbortSignal, read: () => Promise<T>, timeout: Failure) {
  if (signal.aborted) throw timeout
  let cancel: () => void = () => {}
  const expired = new Promise<never>((_, reject) => {
    cancel = () => reject(timeout)
    signal.addEventListener('abort', cancel, { once: true })
  })
  try {
    const result = await Promise.race([expired, read()])
    if (signal.aborted) throw timeout
    return result
  } catch (error) {
    throw signal.aborted ? timeout : error
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

function validEntry(file: Entry) {
  if (!file || typeof file.name !== 'string' || typeof file.oss !== 'boolean') return false
  if (file.version === null ? !file.oss : typeof file.version !== 'string' || !uuid.test(file.version))
    return false
  const original = file.bucket === 'childhood-originals'
  if (file.oss) {
    if (
      typeof file.bytes !== 'number' ||
      !Number.isSafeInteger(file.bytes) ||
      file.bytes <= 0 ||
      file.bytes > (original ? 64 : 20) * 1024 ** 2 ||
      typeof file.sha256 !== 'string' ||
      !digest.test(file.sha256) ||
      (original && file.name !== file.sha256)
    )
      return false
  } else if (file.bytes !== null || file.sha256 !== null) return false
  if (original) return digest.test(file.name)
  const parts = file.name.split('/')
  return file.bucket === 'cms-media' && parts.length === 2 && uuid.test(parts[0]) && variant.test(parts[1])
}

function manifest(job: { lease: string; files: Entry[] }) {
  const invalid = new Failure(502, '清理清单核验失败，请检查服务配置。')
  if (
    typeof job?.lease !== 'string' ||
    !uuid.test(job.lease) ||
    !Array.isArray(job.files) ||
    !job.files.length
  )
    throw invalid
  const seen = new Set<string>()
  for (const file of job.files) {
    if (!validEntry(file)) throw invalid
    const key = file.bucket + '/' + file.name
    if (seen.has(key)) throw invalid
    seen.add(key)
  }
  return job
}

// On retry a missing object is accepted only for a specific NoSuchKey.
// A reused key, changed file or incomplete read cannot authorize deletion.
async function verifiedKey(file: Entry, oss: NonNullable<Options['oss']>, signal: AbortSignal) {
  const key = file.bucket + '/' + file.name
  const body = await oss.read(key, signal)
  if (body === null) return null
  const hash = createHash('sha256')
  let total = 0
  for await (const chunk of body) {
    signal.throwIfAborted()
    total += chunk.length
    if (total > file.bytes!) throw Error('文件长度不符')
    hash.update(chunk)
  }
  if (total !== file.bytes || hash.digest('hex') !== file.sha256) throw Error('文件校验不符')
  return key
}

// Clean exact legacy versions first. A denied or over-quota Storage request
// must leave the OSS copies intact. No automatic retry of a destructive call.
async function removeFiles(
  files: Entry[],
  oss: NonNullable<Options['oss']>,
  removeStorage: (bucket: string, prefixes: { path: string; versionId: string }[]) => Promise<unknown>,
  check: () => Promise<boolean>,
  signal: AbortSignal,
) {
  for (const bucket of ['cms-media', 'childhood-originals']) {
    const versions = files.flatMap((f) =>
      f.bucket === bucket && f.version ? [{ path: f.name, versionId: f.version }] : [],
    )
    for (let i = 0; i < versions.length; i += 50) {
      if (await check()) break
      const prefixes = versions.slice(i, i + 50)
      const removed = await removeStorage(bucket, prefixes)
      if (!Array.isArray(removed)) throw Error('旧副本清理未确认')
      const requested = new Map(prefixes.map(({ path, versionId }) => [path, versionId]))
      for (const row of removed) {
        if (
          !requested.has(row?.name) ||
          (row.bucket_id != null && row.bucket_id !== bucket) ||
          (row.version != null && row.version !== requested.get(row.name))
        )
          throw Error('旧副本版本不符')
        requested.delete(row.name)
      }
      // An interrupted run may already have removed some or all versions.
      // The next lease check must prove that none remain before OSS deletion.
    }
  }
  if (!(await check())) throw Error('仍有旧副本')
  const owned = files.filter((f) => f.oss)
  for (let i = 0; i < owned.length; i += 4) {
    signal.throwIfAborted()
    const reads = await Promise.allSettled(
      owned.slice(i, i + 4).map((file) => verifiedKey(file, oss, signal)),
    )
    const keys = reads.flatMap((result) => {
      if (result.status === 'rejected') throw Error('文件校验未完成')
      return result.value ? [result.value] : []
    })
    if (!(await oss.unversioned(signal)) || !(await check())) throw Error('清理条件已变化')
    signal.throwIfAborted()
    const results = await Promise.allSettled(keys.map((key) => oss.remove(key, signal)))
    if (results.some((result) => result.status === 'rejected')) throw Error('清理未完成')
  }
}

export function createHandler({ origin, serverKey, publicKey, oss }: Options) {
  const service = new Headers({ apikey: serverKey, 'Content-Type': 'application/json' })
  if (!serverKey.startsWith('sb_secret_')) service.set('Authorization', 'Bearer ' + serverKey)

  return async function handle(req: Request): Promise<Response> {
    const start = Date.now()
    let stage: 'input' | 'admin' | 'bucket' | 'destination' | 'ready' | undefined
    const login = new Failure(401, '请重新登录管理员账号。')
    const config = new Failure(503, '请核对清理服务的存储配置、权限和版本控制状态。')
    let failure = new Failure(503, '暂时无法核验管理员身份，请稍后重试。')
    try {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
      if (req.method !== 'POST') throw new Failure(405, '仅接受确认请求。')
      const url = new URL(req.url)
      if (!/^(?:(?:\/functions\/v1)?\/childhood-trash)?\/?$/.test(url.pathname) || url.search)
        throw new Failure(404, '请求地址无效。')
      const authorization = req.headers.get('authorization')
      if (!authorization || !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) throw login
      stage = 'input'
      const item = await selection(req)
      // A confirmed operation retains its single budget within the lease.
      const signal = AbortSignal.timeout(item ? 100_000 : 16_000)
      stage = item ? undefined : 'admin'
      if (!item) console.info('trash-preview start')
      async function send(path: string, body: object, auth = service) {
        signal.throwIfAborted()
        const res = await fetch(origin + path, {
          method: path.startsWith('/storage/') ? 'DELETE' : 'POST',
          headers: auth,
          body: JSON.stringify(body),
          redirect: 'error',
          cache: 'no-store',
          signal,
        })
        if (res.status !== 200) {
          await res.body?.cancel()
          if (path.startsWith('/storage/') && [402, 413, 429, 507].includes(res.status))
            throw new Failure(503, '旧存储的额度或请求受限，已停止清理。请核对服务状态，四分钟后重新确认。')
          if (auth !== service && res.status === 401) throw login
          if (auth !== service && res.status === 403) throw new Failure(403, '仅管理员可清理回收站。')
          throw failure
        }
        return res.json()
      }

      // PostgREST verifies the caller's JWT and the existing administrator
      // list. No service credential is sent until this returns literal true.
      if (!publicKey || publicKey === serverKey || publicKey.startsWith('sb_secret_')) throw config
      const user = new Headers({ apikey: publicKey, authorization, 'Content-Type': 'application/json' })
      async function authenticate() {
        if ((await send('/rest/v1/rpc/cms_is_admin', {}, user)) !== true)
          throw new Failure(403, '仅管理员可清理回收站。')
      }
      if (item) await authenticate()
      else await previewRead(signal, authenticate, failure)
      if (!item) stage = 'bucket'
      failure = config
      if (!serverKey || !oss) throw config
      const destination = { p_destination: oss.destination }
      if (!item) {
        const bucketTimeout = new Failure(503, '核对存储空间版本超时，请取消后重试。未执行删除。')
        if (!(await previewRead(signal, () => oss.unversioned(signal), bucketTimeout))) throw config
        stage = 'destination'
        const ready = () => send('/rest/v1/rpc/childhood_trash_ready', destination)
        const databaseTimeout = new Failure(503, '核对存储目标超时，请取消后重试。未执行删除。')
        if ((await previewRead(signal, ready, databaseTimeout)) !== true) throw config
        stage = 'ready'
        return Response.json({ ready: true }, { headers })
      }

      if (!(await oss.unversioned(signal))) throw config
      failure = new Failure(409, '回收站已变动或正在清理，请稍后刷新重试。')
      const { lease, files } = manifest(
        await send('/rest/v1/rpc/childhood_trash_begin', { ...item, ...destination }),
      )
      failure = new Failure(503, '清理尚未确认，请在四分钟后刷新重试。')
      const claim = { p_id: item.p_id, p_lease: lease }
      async function check() {
        await authenticate()
        const status = await send('/rest/v1/rpc/childhood_trash_check', claim)
        if (status?.ok !== true || typeof status.storageClear !== 'boolean') throw failure
        return status.storageClear
      }
      await removeFiles(
        files,
        oss,
        (bucket, prefixes) => send('/storage/v1/object/' + bucket, { prefixes }),
        check,
        signal,
      )
      await authenticate()
      const done = await send('/rest/v1/rpc/childhood_trash_finish', claim)
      if (done !== true) throw failure
      return Response.json({ ok: true, id: item.p_id }, { headers })
    } catch (error) {
      const { status, message } = error instanceof Failure ? error : failure
      return Response.json({ error: message }, { status, headers })
    } finally {
      // Only fixed stage labels and elapsed time. Never log a user, credential,
      // request, file path, remote response or exception.
      if (stage && (stage !== 'input' || Date.now() - start >= 3900))
        console.info('trash-preview', stage, Date.now() - start, 'ms')
    }
  }
}
