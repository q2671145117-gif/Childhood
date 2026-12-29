import { deadline } from './network'
import { useEffect, useState } from 'react'
import type { DBSchema } from 'idb'
import { cloud } from './cloud/environment'

export type FilmOptions = { mode: 'home' | 'rooms' | 'all'; intensity: number }
export type FilmClip = FilmOptions & { name: string }
export type FilmSource = FilmClip & { url: string; revoke: () => void }

export const filmName = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm)$/

export function validClip(value: FilmClip) {
  return (
    typeof value?.name === 'string' &&
    filmName.test(value.name) &&
    ['home', 'rooms', 'all'].includes(value.mode) &&
    Number.isInteger(value.intensity) &&
    value.intensity >= 0 &&
    value.intensity <= 100
  )
}

type FileClip = { name: string; file: Blob }
interface FilmDB extends DBSchema {
  draft: { key: string; value: { version: string; clip: FileClip | null } }
  live: { key: string; value: FileClip & FilmOptions }
}

const channel = 'childhood-in-light-63-film'
export async function localFilmDB() {
  if (cloud) throw Error('云端模式不读取本机视频。')
  const { openDB } = await import('idb')
  return openDB<FilmDB>(channel, 1, {
    upgrade(db) {
      db.createObjectStore('draft')
      db.createObjectStore('live')
    },
  })
}

export function filmChanged() {
  window.dispatchEvent(new Event(channel))
  try {
    const tabs = new BroadcastChannel(channel)
    tabs.postMessage('refresh')
    tabs.close()
  } catch {
    // Cross-tab notifications are optional.
  }
}

export async function resetLocalFilm() {
  const db = await localFilmDB()
  try {
    const tx = db.transaction(['draft', 'live'], 'readwrite')
    await Promise.all([tx.objectStore('draft').clear(), tx.objectStore('live').clear(), tx.done])
    filmChanged()
  } finally {
    db.close()
  }
}

// Only published metadata is fetched. A missing add-on or a failed read
// leaves the existing exhibition intact, even in a signed-in browser.
export async function readPublicFilm(): Promise<FilmSource | null> {
  try {
    if (cloud) {
      const headers = new Headers({ apikey: cloud.key, 'Content-Type': 'application/json' })
      if (!cloud.key.startsWith('sb_publishable_')) headers.set('Authorization', 'Bearer ' + cloud.key)
      const response = await fetch(cloud.url + '/rest/v1/rpc/childhood_public_film', {
        method: 'POST',
        headers,
        body: '{}',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: deadline(12000),
      })
      if (!response.ok) return null
      const clip = await response.json()
      if (!validClip(clip)) return null
      return {
        name: clip.name,
        mode: clip.mode,
        intensity: clip.intensity,
        url: cloud.url + '/functions/v1/childhood-film/media/' + clip.name,
        revoke() {},
      }
    }
    const db = await localFilmDB()
    try {
      const clip = await db.get('live', 'film')
      if (!clip || !validClip(clip)) return null
      const url = URL.createObjectURL(clip.file)
      return {
        name: clip.name,
        mode: clip.mode,
        intensity: clip.intensity,
        url,
        revoke: () => URL.revokeObjectURL(url),
      }
    } finally {
      db.close()
    }
  } catch {
    return null
  }
}

export function usePublicFilm() {
  // Wait for the first public selection before choosing the default short.
  const [film, setFilm] = useState<FilmSource | null>()
  useEffect(() => {
    let current: FilmSource | null = null
    let request = 0
    async function refresh() {
      const id = ++request
      const next = await readPublicFilm()
      if (id !== request) return next?.revoke()
      if (current && next && next.name === current.name) {
        next.revoke()
        if (current.mode === next.mode && current.intensity === next.intensity) return
        current = { ...current, mode: next.mode, intensity: next.intensity }
        setFilm(current)
        return
      }
      current?.revoke()
      current = next
      setFilm(next)
    }
    const visible = () => {
      if (!document.hidden) void refresh()
    }
    let tabs: BroadcastChannel | undefined
    try {
      tabs = new BroadcastChannel(channel)
      tabs.onmessage = refresh
    } catch {
      // The visibility and in-tab listeners still work.
    }
    void refresh()
    window.addEventListener(channel, refresh)
    document.addEventListener('visibilitychange', visible)
    const timer = cloud ? window.setInterval(visible, 120000) : undefined
    return () => {
      request++
      current?.revoke()
      window.clearInterval(timer)
      tabs?.close()
      window.removeEventListener(channel, refresh)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
  return film
}
