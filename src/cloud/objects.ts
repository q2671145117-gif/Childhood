import { chineseError, client, readSite, type Site } from './client'
import { cloud } from './environment'
import { MediaFailure, UploadStop } from './uploadReceipt'
import { serviceHint } from './requests'

// A grid of private previews uses the mode already read on admin login.
// Refreshing the studio refreshes this hint. Writes always recheck the server.
export let previewStorage: NonNullable<Site['storage']> = 'supabase'
export function setPreviewStorage(site: Site | null) {
  previewStorage = site?.storage ?? 'supabase'
}

export async function storageMode() {
  const site = await readSite()
  if (previewStorage !== 'supabase' && !site?.storage) throw Error('无法确认云端存储设置，请刷新后重试。')
  return site?.storage ?? 'supabase'
}

export async function mediaRequest(
  path: string,
  options: RequestInit = {},
  alternate = false,
): Promise<Response> {
  if (!cloud || !path.startsWith('/')) throw Error('照片存储地址无效。')
  const base = new URL('/functions/v1/childhood-media', cloud.url).href
  const url = new URL(base + path)
  if (!url.href.startsWith(base + '/')) throw Error('照片存储地址无效。')
  // Only a retry of the same authenticated upload/list may use the
  // project's public reading-region hint. No fallback host or credential.
  if (
    alternate &&
    (path.startsWith('/list/') || (path.startsWith('/object/cms-media/') && options.method === 'PUT'))
  )
    url.search = serviceHint(cloud.region)
  const { data, error } = await client.auth.getSession()
  if (error || !data.session?.access_token)
    throw new UploadStop(chineseError(error, '登录已过期，请重新登录后重试。'))
  const headers = new Headers(options.headers)
  headers.set('Authorization', 'Bearer ' + data.session.access_token)
  headers.set('apikey', cloud.key)
  const response = await fetch(url, {
    ...options,
    headers,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
  }).catch((cause) => {
    throw new MediaFailure(chineseError(cause, '连接照片存储服务失败，请重试。'))
  })
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new MediaFailure(chineseError({ status: response.status }, '照片存储操作失败，请重试。'), response)
  }
  return response
}

export async function previewBlob(path: string, signal: AbortSignal) {
  signal.throwIfAborted()
  if (previewStorage === 'oss') {
    const response = await mediaRequest('/object/cms-media/' + path, { signal })
    return response.blob()
  }
  const { data, error } = await client.storage.from('cms-media').download(path, {}, { signal })
  if (error) throw Error(chineseError(error, '读取私密照片失败。'))
  return data
}
