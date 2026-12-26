import { Client, GetObject, PutObject, StaticCredentialsProvider } from 'npm:@alicloud/oss-v2@0.1.0'

export function filmBucket(region: string, bucket: string, id: string, secret: string) {
  if (
    !/^cn-[a-z0-9-]+$/.test(region) ||
    region === 'cn-hongkong' ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
    !id ||
    !secret
  )
    return null
  const destination = bucket + '.oss-' + region + '.aliyuncs.com'
  const client = new Client({ region, credentialsProvider: new StaticCredentialsProvider(id, secret) })

  // Presigned requests stay between the worker and the configured private bucket.
  async function request(key: string, range?: string, body?: Uint8Array, contentType?: string) {
    const options = { expiresInSeconds: 90 }
    const signed = body
      ? await client.presign(
          new PutObject({
            bucket,
            key,
            contentType,
            forbidOverwrite: true,
            cacheControl: 'private, no-store',
          }),
          options,
        )
      : await client.presign(
          new GetObject({ bucket, key, range, rangeBehavior: range ? 'standard' : undefined }),
          options,
        )
    if (new URL(signed.url).origin !== 'https://' + destination) throw Error('OSS 地址不匹配')
    const headers = new Headers(signed.signedHeaders)
    if (body && headers.get('x-oss-forbid-overwrite') !== 'true') throw Error('需要禁止覆盖')
    if (body) headers.set('Cache-Control', 'private, no-store')
    if (range) headers.set('Range', range)
    return fetch(signed.url, {
      method: signed.method,
      headers,
      body: body as BodyInit | undefined,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(65000),
    })
  }
  return {
    destination,
    get: (key: string, range?: string) => request(key, range),
    put: (key: string, bytes: Uint8Array, type: string) => request(key, undefined, bytes, type),
  }
}
