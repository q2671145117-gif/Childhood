import * as OSS from 'npm:@alicloud/oss-v2@0.1.0'
import { createBrowserTransport } from 'npm:@alicloud/oss-v2@0.1.0/browser'

export function trashBucket(region: string, bucket: string, id: string, secret: string) {
  if (
    !/^cn-[a-z0-9-]+$/.test(region) ||
    region === 'cn-hongkong' ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
    !id ||
    !secret
  )
    return null

  const client = new OSS.Client({
    region,
    credentialsProvider: new OSS.StaticCredentialsProvider(id, secret),
    // Edge uses native fetch. Do not depend on Node HTTP connection pools.
    transport: createBrowserTransport(),
    retryMaxAttempts: 1,
  })

  async function unversioned(signal: AbortSignal) {
    const result = await client.send(new OSS.GetBucketVersioning({ bucket }), { signal })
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
      const result = await client.send(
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
    const result = await client.send(new OSS.DeleteObject({ bucket, key }), { signal })
    if (result.statusCode !== 204 || result.deleteMarker || result.versionId !== undefined)
      throw Error('未确认文件已删除')
    await read(key, signal, true)
  }

  return { destination: bucket + '.oss-' + region + '.aliyuncs.com', unversioned, read, remove }
}
