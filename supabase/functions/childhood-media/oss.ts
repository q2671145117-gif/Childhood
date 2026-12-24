import { Client, GetObject, PutObject, StaticCredentialsProvider } from 'npm:@alicloud/oss-v2@0.1.0'

export function privateBucket(region: string, bucket: string, id: string, secret: string) {
  if (
    !/^cn-[a-z0-9-]+$/.test(region) ||
    region === 'cn-hongkong' ||
    !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
    !id ||
    !secret
  ) {
    throw Error('请检查 OSS 地域、存储空间和访问凭证')
  }
  const destination = bucket + '.oss-' + region + '.aliyuncs.com'
  const client = new Client({ region, credentialsProvider: new StaticCredentialsProvider(id, secret) })

  // The SDK signs the request inside this function. Never relay its URL,
  // origin headers, XML errors or credentials to the browser.
  async function request(key: string, body?: Uint8Array, contentType?: string) {
    const options = { expiresInSeconds: 90 }
    const signed = body
      ? await client.presign(new PutObject({ bucket, key, contentType, forbidOverwrite: true }), options)
      : await client.presign(new GetObject({ bucket, key }), options)
    if (new URL(signed.url).origin !== 'https://' + destination) throw Error('OSS 地址不匹配')
    const headers = new Headers(signed.signedHeaders)
    if (body && headers.get('x-oss-forbid-overwrite') !== 'true') throw Error('需要禁止覆盖')
    return fetch(signed.url, {
      method: signed.method,
      headers,
      body: body as BodyInit | undefined,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(65000),
    })
  }
  return { destination, request }
}
