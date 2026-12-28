import { deadline } from '../network.ts'
import type { connection } from './config'

type Connection = NonNullable<ReturnType<typeof connection>>
export type ReadingRegion = 'ap-northeast-2'

// Only the production exhibition uses the Seoul database and the Hangzhou
// bucket. A fork, a loopback server or a custom gateway keeps its own routing.
export function readingRegion(config: Connection, repository?: string): ReadingRegion | undefined {
  if (
    repository === 'q2671145117-gif/Childhood' &&
    /^https:\/\/[a-z0-9]+\.supabase\.co$/.test(config.url) &&
    config.archive === config.url + '/functions/v1/archive'
  )
    return 'ap-northeast-2'
}

// The region hint used by Supabase's FunctionsClient works for <img>
// without an extra CORS preflight. Never accept it from an archive row.
export function serviceHint(region?: ReadingRegion) {
  return region ? '?forceFunctionRegion=' + region : ''
}

// Shared descriptions keep the inline head start and all normal reads on
// the same public-only, credential-free transport. Never serialize a session.
type Read = [url: string, init: RequestInit, timeout: number]
const anonymous = {
  cache: 'no-store',
  credentials: 'omit',
  redirect: 'error',
  referrerPolicy: 'no-referrer',
} as const

export function archiveRequest(archive: string, region?: ReadingRegion): Read {
  const url = new URL(archive)
  if (region && url.pathname === '/functions/v1/archive') url.search = serviceHint(region)
  return [url.href, anonymous, 30000]
}

export function settingsRequest({ url, key }: Connection): Read {
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' }
  if (!key.startsWith('sb_publishable_')) headers.Authorization = 'Bearer ' + key
  return [
    url + '/rest/v1/rpc/childhood_public_settings',
    { ...anonymous, method: 'POST', headers, body: '{}' },
    12000,
  ]
}

export function read([url, init, timeout]: Read) {
  return fetch(url, { ...init, signal: deadline(timeout) })
}
