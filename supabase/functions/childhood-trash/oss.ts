import * as OSS from 'npm:@alicloud/oss-v2@0.1.0'

// Keep the SDK's operation serializers, signer and response checks. Use Edge's
// own fetch for the wire, with a fixed HTTPS origin and no redirect or cache.
function trashTransport(destination: string, route: 'standard' | 'dual'): OSS.HttpTransport {
  return {
    async send(request, options) {
      const url = new URL(request.url)
      const version = url.pathname === '/' && url.searchParams.get('versioning') === ''
      const params = [...url.searchParams.keys()].filter(
        (k) => !/^x-oss-(signature|signature-version|expires|date|credential|additional-headers)$/.test(k),
      )
      const photo =
        /^\/(?:cms-media\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/(?:display|medium|thumb|focus|ambient)\.webp|childhood-originals\/[a-f0-9]{64})$/.test(
          url.pathname,
        )
      if (
        url.origin !== 'https://' + destination ||
        url.username ||
        url.password ||
        url.hash ||
        request.body ||
        !url.searchParams.has('x-oss-signature') ||
        (version
          ? request.method !== 'GET' || params.length !== 1
          : !photo || params.length || !['GET', 'DELETE'].includes(request.method))
      )
        throw Error('OSS 请求不符合清理范围')
      const signal = options.signal
      if (!(signal instanceof AbortSignal)) throw Error('需要限时请求')
      signal.throwIfAborted()
      const signed = new Headers(request.headers.toRecord())
      signed.delete('User-Agent')
      let res: Response
      try {
        res = await fetch(url.href, {
          method: request.method,
          headers: signed,
          cache: 'no-store',
          redirect: 'error',
          signal,
        })
      } catch {
        // Mark cancellation only while waiting for headers. Never retry an
        // ambiguous HTTP response, error document or interrupted body.
        if (version && signal.aborted) throw new VersionReadTimeout()
        throw Error('未收到 OSS 回应')
      }
      if (version) console.info('trash-oss HTTP', res.status, route)
      const meta = {
        status: res.statusText,
        statusCode: res.status,
        headers: Object.fromEntries(res.headers),
      }
      const reader = res.body?.getReader()
      if (!reader) return meta
      // Photo bytes flow directly into the integrity check. Only small control
      // and error responses can be buffered, and the same bytes may be read twice.
      let buffered: Uint8Array | undefined
      const next = async () => {
        const part = await reader.read()
        return part.done ? null : part.value
      }
      const cancel = () => reader.cancel()
      if (version || !res.ok || res.status === 203 || !options.responseStream) {
        const data = new Uint8Array(65536)
        let size = 0
        for (;;) {
          const part = await next()
          if (!part) break
          if (part.length + size > data.length) {
            await cancel()
            throw Error('OSS 回应过长')
          }
          data.set(part, size)
          size += part.length
        }
        buffered = data.subarray(0, size)
      }
      const bytes = async () => {
        if (!buffered) throw Error('请以流式读取照片')
        return buffered
      }
      const body: OSS.ResponseBody = {
        bytes,
        text: async () => new TextDecoder().decode(await bytes()),
        stream: () => {
          if (buffered) throw Error('无法读取照片')
          return { read: next, cancel }
        },
        cancel,
      }
      return { ...meta, body }
    },
  }
}

class VersionReadTimeout extends Error {}

export function trashBucket(region: string, bucket: string, id: string, secret: string) {
  if (
    !/^cn-[a-z0-9-]+$/.test(region) ||
    region === 'cn-hongkong' ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
    !id ||
    !secret
  )
    return null

  const destination = bucket + '.oss-' + region + '.aliyuncs.com'
  const credentialsProvider = new OSS.StaticCredentialsProvider(id, secret)
  const makeClient = (dual: boolean) =>
    new OSS.Client({
      region,
      credentialsProvider,
      useDualStackEndpoint: dual,
      transport: dual
        ? trashTransport(bucket + '.' + region + '.oss.aliyuncs.com', 'dual')
        : trashTransport(destination, 'standard'),
      // As for media, use the SDK's short-lived URL mode inside the function.
      // Some OSS operations are only available via send(), not presign().
      signer: {
        sign(request, context) {
          context.authHeader = false
          context.signTime = new Date()
          context.expirationTime = new Date(context.signTime.getTime() + 60_000)
          return new OSS.SignerV4().sign(request, context)
        },
      },
      retryMaxAttempts: 1,
    })
  // Both clients address the very same private bucket. Retain the canonical
  // receipt destination while preferring the dual-stack route from Edge.
  const primary = makeClient(true)
  const standard = makeClient(false)
  const viaStandard = new WeakSet<AbortSignal>()
  const clientFor = (signal: AbortSignal) => (viaStandard.has(signal) ? standard : primary)

  // Only a timed-out read of bucket settings can select the second official
  // hostname for this request. Never replay a mutation or retry a denial.
  async function versionProbe(signal: AbortSignal) {
    signal.throwIfAborted()
    const query = new OSS.GetBucketVersioning({ bucket })
    if (viaStandard.has(signal)) return standard.send(query, { signal })
    const deadline = AbortSignal.timeout(5000)
    try {
      return await primary.send(query, { signal: AbortSignal.any([signal, deadline]) })
    } catch (err) {
      if (
        signal.aborted ||
        !deadline.aborted ||
        !(err instanceof OSS.OperationError) ||
        !err.contains((e) => e instanceof VersionReadTimeout)
      )
        throw err
      const result = await standard.send(query, { signal })
      viaStandard.add(signal)
      return result
    }
  }

  async function unversioned(signal: AbortSignal) {
    const result = await versionProbe(signal).catch((err) => {
      // No SDK exception, URL, response XML or request headers in the logs.
      const cause = err instanceof OSS.OperationError && err.contains((e) => e instanceof OSS.ServiceError)
      const code = cause instanceof OSS.ServiceError ? cause.code : ''
      console.info(
        'trash-oss',
        ['AccessDenied', 'InvalidAccessKeyId', 'RequestTimeTooSkewed', 'SignatureDoesNotMatch'].includes(code)
          ? code
          : 'unavailable',
      )
      throw err
    })
    const config = result.versioningConfiguration
    // Enabled and Suspended both leave recoverable versions behind.
    return (
      result.statusCode === 200 &&
      !!config &&
      typeof config === 'object' &&
      !Array.isArray(config) &&
      config.status === undefined
    )
  }

  // A bare 404, missing bucket, access error or version marker is not proof
  // of absence. Use the same test before deletion and after an uncertain reply.
  async function read(key: string, signal: AbortSignal, probe = false) {
    signal.throwIfAborted()
    try {
      const result = await clientFor(signal).send(
        new OSS.GetObject({ bucket, key, ...(probe ? { range: 'bytes=0-0' } : {}) }),
        { signal },
      )
      if (probe || result.statusCode !== 200 || !result.body || result.deleteMarker || result.versionId) {
        await result.body?.cancel()
        throw Error('无法确认文件状态')
      }
      // oss-v2 exposes a one-shot pull cursor, not a Web Streams response.
      // Cancel the cursor if the verifier exits early (including a size mismatch).
      const cursor = result.body.stream()
      let cancelled = false
      const cancel = () => {
        if (cancelled) return
        cancelled = true
        return cursor.cancel?.()
      }
      return new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            signal.throwIfAborted()
            const bytes = await cursor.read()
            if (cancelled) return
            if (bytes === null) controller.close()
            else controller.enqueue(bytes)
          } catch (error) {
            await cancel()
            throw error
          }
        },
        cancel,
      })
    } catch (error) {
      if (error instanceof OSS.OperationError) {
        const cause = error.contains((e) => e instanceof OSS.ServiceError)
        if (
          cause instanceof OSS.ServiceError &&
          cause.statusCode === 404 &&
          cause.code === 'NoSuchKey' &&
          !cause.headers['x-oss-delete-marker'] &&
          !cause.headers['x-oss-version-id']
        )
          return null
      }
      throw error
    }
  }

  async function remove(key: string, signal: AbortSignal) {
    signal.throwIfAborted()
    const result = await clientFor(signal).send(new OSS.DeleteObject({ bucket, key }), { signal })
    if (result.statusCode !== 204 || result.deleteMarker || result.versionId !== undefined)
      throw Error('未确认文件已删除')
    await read(key, signal, true)
  }

  return { destination, unversioned, read, remove }
}
