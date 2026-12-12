import type { Settings } from '../types'
import { defaults } from '../seed'
import { cloud } from './environment'

export const emptySettings: Settings = { ...defaults, covers: [] }

// Anonymous request even in a browser currently signed in to the studio.
export async function publicSettings(): Promise<Settings> {
  if (!cloud) return defaults
  const headers: Record<string, string> = { apikey: cloud.key, 'Content-Type': 'application/json' }
  if (!cloud.key.startsWith('sb_publishable_')) headers.Authorization = 'Bearer ' + cloud.key
  const res = await fetch(cloud.url + '/rest/v1/rpc/childhood_public_settings', {
    method: 'POST',
    headers,
    body: '{}',
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  })
  // Existing projects can show their public archive before installing the add-on.
  if (res.status === 404) return emptySettings
  if (!res.ok) throw Error('首页配置加载失败，请稍后重试。')
  const value = await res.json()
  if (!value) return emptySettings
  if (
    !Array.isArray(value.covers) ||
    !value.covers.every((id: unknown) => typeof id === 'string') ||
    typeof value.intro !== 'string' ||
    typeof value.letter !== 'string'
  )
    throw Error('首页配置格式无效。')
  return value
}
