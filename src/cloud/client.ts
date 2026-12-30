import { createClient, type SupabaseClient } from '@supabase/supabase-js'

import { cloud } from './environment'
import { UploadStop } from './uploadReceipt'
import type { Settings } from '../types'

export type ItemKind = 'photo' | 'child' | 'album' | 'chapter' | 'settings'
export interface CmsItem {
  kind: ItemKind
  id: string
  data: Record<string, any>
  status: 'draft' | 'published'
  consented: boolean
  media_key: string | null
  checksum: string | null
  deleted_at: string | null
  updated_at: string
  published_at: string | null
}

if (!cloud) throw new Error('尚未配置云端连接。')

// Keep this site's tokens separate from the other Pages application on this origin.
export const authStorageKey = 'childhood-studio-v2:' + new URL(cloud.url).host
export const client: SupabaseClient = createClient(cloud.url, cloud.key, {
  auth: {
    storageKey: authStorageKey,
    storage: window.sessionStorage,
    detectSessionInUrl: false,
  },
})

// A gateway failure on a claim, configuration read or draft commit
// affects the batch. Only the caller can decide whether to resume.
function rpcError(error: { code: string }, status: number, operation: string) {
  if (status === 0 || status >= 500 || [401, 403, 408, 429].includes(status)) {
    const stage =
      operation === 'cms_claim_photo_import'
        ? '照片查重'
        : operation === 'cms_save_items'
          ? '保存草稿'
          : operation === 'childhood_site_read'
            ? '读取存储设置'
            : ''
    const reason =
      error.code === '53100' || error.code === '42501'
        ? chineseError({ code: error.code })
        : status === 0
          ? '连接中断，请检查网络。'
          : status === 408
            ? '请求超时，请稍后再试。'
            : chineseError({ status })
    return new UploadStop((stage ? stage + ' · ' : '') + reason)
  }
  return new Error(chineseError(error))
}

export async function rpc<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error, status } = await client.rpc(name, args)
  if (error) throw rpcError(error, status, name)
  // CMS release RPCs record a failed review and can return HTTP 200.
  if (data?.ok === false) throw new Error(chineseError(data.error, '服务器未确认操作，请刷新后重试。'))
  return data as T
}

export type Site = {
  version: string
  draft: Settings | null
  published: boolean
  pending: boolean
  storage?: 'supabase' | 'copy' | 'oss'
}

export async function readSite(): Promise<Site | null> {
  const { error, data, status } = await client.rpc('childhood_site_read')
  if (error?.code === 'PGRST202') return null
  if (error) throw rpcError(error, status, 'childhood_site_read')
  if (data?.storage !== undefined && !['supabase', 'copy', 'oss'].includes(data.storage))
    throw Error('照片存储设置异常，请核对云端配置。')
  return data
}

export function chineseError(error: unknown, fallback = '操作未完成，请稍后重试。') {
  const details = error && typeof error === 'object' ? (error as Record<string, unknown>) : {}
  const message = String(details.message ?? (typeof error === 'string' ? error : ''))
  const code = String(details.code ?? '')
  const status = Number(details.statusCode ?? details.status)
  if (/[\u3400-\u9fff]/.test(message) && !/[<>]/.test(message)) return message
  if (/invalid login|invalid credentials/i.test(message)) return '邮箱或密码不正确。'
  if (/email not confirmed/i.test(message)) return '此管理员邮箱尚未确认。'
  if (status === 401 || /jwt expired|invalid jwt|session.*expired/i.test(message))
    return '登录已过期，请重新登录后重试。'
  if (status === 429 || /rate limit|too many requests/i.test(message)) return '请求过于频繁，请稍后再试。'
  if (status === 413 || /payload too large|exceeded the maximum allowed size/i.test(message))
    return '文件超过存储服务允许的单文件大小。'
  if (status === 415 || /mime type.*not supported/i.test(message)) return '存储服务不接受该图片格式。'
  if (code === '53100' || /storage quota|disk full|no space left/i.test(message))
    return '服务端存储空间已满，请检查存储用量。'
  if (code === '40001' || code === '40P01') return '档案正在另一处更新，请重新读取后重试。'
  if (code === 'PGRST202') return '数据库缺少当前版本所需的后台接口，请核对 CMS 部署版本。'
  if (/failed to fetch|network|timeout|timed out|load failed/i.test(message))
    return '连接服务失败，请检查网络后重试。'
  if (
    status === 403 ||
    code === '42501' ||
    /row.level|forbidden|permission denied|unauthorized/i.test(message)
  )
    return '账号没有执行此操作的权限。'
  if (status >= 500 && status <= 599) return `服务暂时不可用（HTTP ${status}），请稍后重试。`
  return fallback
}

export async function fetchItems() {
  const rows: CmsItem[] = []
  for (let offset = 0; ; offset += 500) {
    const result = await client
      .from('cms_items')
      .select('*')
      .in('kind', ['photo', 'child'])
      .order('kind')
      .order('id')
      .range(offset, offset + 499)
    if (result.error) throw new Error(chineseError(result.error))
    rows.push(...(result.data as CmsItem[]))
    if (result.data.length < 500) return rows
  }
}
