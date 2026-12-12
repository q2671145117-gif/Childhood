import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { defaults, seed } from './seed'
import type { Photo, Settings, Upload, Edits } from './types'

type RecordPhoto = (Photo | Upload) & { added?: number }
interface LibraryDB extends DBSchema {
  photos: { key: string; value: RecordPhoto }
  preferences: { key: string; value: Settings }
}

// Only local edits and uploads are persisted. Packaged sample photos remain in the build.
let db: IDBPDatabase<LibraryDB> | undefined
let channel: BroadcastChannel | undefined
let preferences = defaults
let records = new Map<string, RecordPhoto>()
const urls = new Map<string, Pick<Photo, 'src' | 'thumb'>>()
const listeners = new Set<() => void>()
let state = { photos: seed, settings: defaults, trash: [] as Photo[], ready: false, writable: false }

function present(record: RecordPhoto): Photo {
  if (typeof record.src === 'string' && typeof record.thumb === 'string') {
    return { ...record, src: record.src, thumb: record.thumb }
  }
  let pair = urls.get(record.id)
  if (!pair) {
    pair = {
      src: URL.createObjectURL(record.src as Blob),
      thumb: URL.createObjectURL(record.thumb as Blob),
    }
    urls.set(record.id, pair)
  }
  return { ...record, ...pair }
}

function publish() {
  for (const [id, pair] of urls) {
    if (!records.has(id)) {
      URL.revokeObjectURL(pair.src)
      URL.revokeObjectURL(pair.thumb)
      urls.delete(id)
    }
  }
  const uploaded = Array.from(records.values())
    .filter((p) => p.added)
    .sort((a, b) => b.added! - a.added!)
    .map(present)
  const all = uploaded.concat(seed.map((p) => present(records.get(p.id) ?? p)))
  const photos = all.filter((p) => !p.deleted)
  const active = new Set(photos.map((p) => p.id))
  const settings = { ...preferences, covers: preferences.covers.filter((id) => active.has(id)) }
  state = { photos, settings, trash: all.filter((p) => p.deleted), ready: true, writable: !!db }
  listeners.forEach((listener) => listener())
}

async function readLibrary() {
  if (!db) return
  const tx = db.transaction(['photos', 'preferences'])
  const [items, settings] = await Promise.all([
    tx.objectStore('photos').getAll(),
    tx.objectStore('preferences').get('site'),
    tx.done,
  ])
  records = new Map(items.map((p) => [p.id, p]))
  preferences = settings ?? defaults
  publish()
}

const database = () =>
  openDB<LibraryDB>('childhood-in-light-63-demo', 1, {
    upgrade(database) {
      database.createObjectStore('photos', { keyPath: 'id' })
      database.createObjectStore('preferences')
    },
  })

// This read-only path is also available after switching to the cloud.
// Do not construct object URLs or mix in the seed catalog when exporting.
export async function localSnapshot() {
  const local = db ?? (await database())
  try {
    const tx = local.transaction(['photos', 'preferences'], 'readonly')
    const [all, settings] = await Promise.all([
      tx.objectStore('photos').getAll(),
      tx.objectStore('preferences').get('site'),
      tx.done,
    ])
    return {
      records: all.filter(
        (item): item is Upload & { added?: number } => item.src instanceof Blob && item.thumb instanceof Blob,
      ),
      sampleEdits: all.filter((item): item is Photo => typeof item.src === 'string'),
      settings: settings ?? defaults,
      custom: !!settings,
    }
  } finally {
    if (local !== db) local.close()
  }
}
export async function initialize() {
  try {
    db = await database()
    await readLibrary()
  } catch {
    db = undefined
    publish() // The public galleries also work if local storage is blocked.
    return
  }
  try {
    channel = new BroadcastChannel('childhood-in-light-63-demo')
    channel.onmessage = () => {
      void readLibrary()
    }
  } catch {
    // Synchronization across tabs is optional.
  }
}

export function subscribeLocal(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function localState() {
  return state
}

type Change =
  { uploads: Upload[] } | { ids: string[]; patch: Edits } | { settings: Partial<Settings> } | { reset: true }

export async function saveLocal(change: Change) {
  if (!db) throw new Error('浏览器未允许本地存储，无法保存。')
  const tx = db.transaction(['photos', 'preferences'], 'readwrite')
  const photos = tx.objectStore('photos')
  const prefs = tx.objectStore('preferences')
  let items: RecordPhoto[] = []
  let updated: Settings | undefined
  try {
    if ('reset' in change) {
      await Promise.all([photos.clear(), prefs.clear()])
      updated = defaults
    } else if ('settings' in change) {
      updated = { ...((await prefs.get('site')) ?? defaults), ...change.settings }
      await prefs.put(updated, 'site')
    } else {
      if ('uploads' in change) {
        const now = Date.now()
        items = change.uploads.map((p, i) => ({ ...p, added: now - i / change.uploads.length }))
      } else {
        items = await Promise.all(
          change.ids.map(async (id) => {
            const source = (await photos.get(id)) ?? seed.find((p) => p.id === id)
            if (!source) throw new Error('照片已移除，请刷新后重试。')
            return { ...source, ...change.patch }
          }),
        )
      }
      await Promise.all(items.map((item) => photos.put(item)))
    }
    await tx.done
  } catch (error) {
    try {
      tx.abort()
    } catch {
      /* already aborted */
    }
    await tx.done.catch(() => {})
    throw error
  }
  if ('reset' in change) records.clear()
  for (const item of items) records.set(item.id, item)
  if (updated) preferences = updated
  publish()
  channel?.postMessage('saved')
}
