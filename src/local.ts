import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { defaults, seed } from './seed'
import type { Photo, Settings, Upload, Edits, TrashTarget } from './types'

type RecordPhoto = (Photo | Upload) & { added?: number }
// Packaged demo images need a tombstone to prevent the seed fallback on reload.
type StoredPhoto = RecordPhoto | { id: string; purged: true }
interface LibraryDB extends DBSchema {
  photos: { key: string; value: StoredPhoto }
  preferences: { key: string; value: Settings }
}

// Only local edits and uploads are persisted. Packaged sample photos remain in the build.
let db: IDBPDatabase<LibraryDB> | undefined
let channel: BroadcastChannel | undefined
let preferences = defaults
let records = new Map<string, StoredPhoto>()
const urls = new Map<string, Pick<Photo, 'src' | 'thumb'>>()
const listeners = new Set<() => void>()
let state = { photos: seed, settings: defaults, trash: [] as Photo[], ready: false, writable: false }

function isPhoto(item: StoredPhoto): item is RecordPhoto {
  return !('purged' in item)
}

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
    const record = records.get(id)
    if (!record || !isPhoto(record)) {
      URL.revokeObjectURL(pair.src)
      URL.revokeObjectURL(pair.thumb)
      urls.delete(id)
    }
  }
  const uploaded = Array.from(records.values())
    .filter(isPhoto)
    .filter((p) => p.added)
    .sort((a, b) => b.added! - a.added!)
    .map(present)
  const samples = seed
    .map((p) => records.get(p.id) ?? p)
    .filter(isPhoto)
    .map(present)
  const all = uploaded.concat(samples)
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
    const available = all.filter(isPhoto)
    const purged = new Set(all.filter((p) => !isPhoto(p)).map((p) => p.id))
    const site = settings ?? defaults
    return {
      records: available.filter(
        (item): item is Upload & { added?: number } => item.src instanceof Blob && item.thumb instanceof Blob,
      ),
      sampleEdits: available.filter((item): item is Photo => typeof item.src === 'string'),
      settings: { ...site, covers: site.covers.filter((id) => !purged.has(id)) },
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
  | { uploads: Upload[] }
  | { ids: string[]; patch: Edits }
  | { purge: TrashTarget[] }
  | { settings: Partial<Settings> }
  | { reset: true }

export async function saveLocal(change: Change) {
  if (!db) throw new Error('浏览器未允许本地存储，无法保存。')
  const tx = db.transaction(['photos', 'preferences'], 'readwrite')
  const photos = tx.objectStore('photos')
  const prefs = tx.objectStore('preferences')
  let items: StoredPhoto[] = []
  const removed: string[] = []
  let updated: Settings | undefined
  try {
    if ('reset' in change) {
      await Promise.all([photos.clear(), prefs.clear()])
      updated = defaults
    } else if ('settings' in change) {
      updated = { ...((await prefs.get('site')) ?? defaults), ...change.settings }
      await prefs.put(updated, 'site')
    } else if ('purge' in change) {
      if (change.purge.length < 1 || change.purge.length > 30) throw Error('每次请选择 1 至 30 张照片。')
      const targets = new Map(change.purge.map(({ id, version }) => [id, version]))
      const ids = [...targets.keys()]
      if (ids.length !== change.purge.length || ids.some((id) => typeof id !== 'string' || !id))
        throw Error('照片选择有误，请重新选择。')

      // Recheck the entire selection in this transaction. Even a restored and
      // re-trashed photo must not be purged by a stale dialog in another tab.
      const selected = await Promise.all(ids.map((id) => photos.get(id)))
      for (const item of selected) {
        if (!item || !isPhoto(item) || item.deleted !== true || item.trashVersion !== targets.get(item.id))
          throw Error('回收站已变化，请刷新后重新选择照片。')
        if (seed.some((p) => p.id === item.id)) items.push({ id: item.id, purged: true })
        else removed.push(item.id)
      }
      // Don't create custom site preferences for an otherwise untouched demo.
      const current = await prefs.get('site')
      if (current?.covers.some((id) => targets.has(id))) {
        updated = { ...current, covers: current.covers.filter((id) => !targets.has(id)) }
        await prefs.put(updated, 'site')
      }
      await Promise.all([...removed.map((id) => photos.delete(id)), ...items.map((item) => photos.put(item))])
    } else {
      if ('uploads' in change) {
        const now = Date.now()
        items = change.uploads.map((p, i) => ({ ...p, added: now - i / change.uploads.length }))
      } else {
        items = await Promise.all(
          change.ids.map(async (id) => {
            const source = (await photos.get(id)) ?? seed.find((p) => p.id === id)
            if (!source || !isPhoto(source)) throw new Error('照片已移除，请刷新后重试。')
            const item = { ...source, ...change.patch }
            if (change.patch.deleted === true)
              item.trashVersion = crypto.getRandomValues(new Uint32Array(4)).join('-')
            if (change.patch.deleted === false) delete item.trashVersion
            return item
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
  for (const id of removed) records.delete(id)
  for (const item of items) records.set(item.id, item)
  if (updated) preferences = updated
  publish()
  channel?.postMessage('saved')
}
