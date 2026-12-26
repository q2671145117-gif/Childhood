import * as OSS from 'npm:@alicloud/oss-v2@0.1.0'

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
    retryMaxAttempts: 2,
  })

  async function unversioned(signal: AbortSignal) {
    const result = await client.send(new OSS.GetBucketVersioning({ bucket }), { signal })
    // Enabled and Suspended both leave recoverable versions behind.
    return (
      result.statusCode === 200 && !!result.versioningConfiguration && !result.versioningConfiguration.status
    )
  }

  async function remove(key: string, signal: AbortSignal) {
    // DeleteObject is idempotent for a missing key in an unversioned bucket.
    const result = await client.send(new OSS.DeleteObject({ bucket, key }), { signal })
    if (result.statusCode !== 204 || result.deleteMarker || result.versionId !== undefined)
      throw Error('未确认文件已删除')

    // A ranged GET gives a specific OSS error even on a retry. A bare 404,
    // a missing bucket, an access error and a delete marker are inconclusive.
    try {
      const read = await client.send(new OSS.GetObject({ bucket, key, range: 'bytes=0-0' }), { signal })
      await read.body?.cancel()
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
          return
      }
      throw error
    }
    throw Error('仍可读取文件')
  }

  return { destination: bucket + '.oss-' + region + '.aliyuncs.com', unversioned, remove }
}
