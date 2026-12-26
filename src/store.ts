import { useSyncExternalStore } from 'react'
import { resetLocalFilm } from './film'
import * as local from './local'
import { cloud } from './cloud/environment'
import { readExhibition } from './cloud/arrival'
import { emptySettings } from './cloud/settings'
import type { Studio } from './cloud/studio'
import type { Change, Person, Photo, Progress, Settings, Upload, UploadReport } from './types'
export type { Upload } from './types'

type Library = {
  photos: Photo[]
  people: Person[]
  trash: Photo[]
  settings: Settings
  cloud: boolean
  ready: boolean
  writable: boolean
  warning?: string
  settingsAvailable: boolean
  settingsPending: boolean
  settingsPublished: boolean
}
const empty: Library = {
  photos: [],
  people: [],
  trash: [],
  settings: emptySettings,
  cloud: !!cloud,
  ready: false,
  writable: false,
  settingsAvailable: !cloud,
  settingsPending: false,
  settingsPublished: false,
}
function channel() {
  const listeners = new Set<() => void>()
  let state = empty
  const subscribe = (f: () => void) => {
    listeners.add(f)
    return () => listeners.delete(f)
  }
  const get = () => state
  return {
    get,
    useState: () => useSyncExternalStore(subscribe, get),
    set(value: Library) {
      state = value
      listeners.forEach((f) => f())
    },
  }
}
const exhibition = channel(),
  administration = channel()
export const useLibrary = exhibition.useState
export const useAdminLibrary = administration.useState

// Never read a private preview or IndexedDB as a substitute for the live catalog.
// Photo objects share references to people and albums. Compare each journal once.
function fingerprint({ photos, people, settings }: Library) {
  return JSON.stringify([
    settings,
    people,
    photos.map((p) => p.metadata),
    [...new Map(photos.map((p) => [p.date, p.album])).values()],
  ])
}
let revision = 0
export async function refreshPublic() {
  if (!cloud) return
  const request = ++revision
  try {
    const [{ photos, people }, settings] = await readExhibition(cloud.archive)
    if (request !== revision) return
    const ids = new Set(photos.map((p) => p.id))
    const next = {
      ...empty,
      ready: true,
      photos,
      people,
      settings: { ...settings, covers: settings.covers.filter((id) => ids.has(id)) },
    }
    // Keep active film strips and scroll effects mounted on a no-change refresh.
    const previous = exhibition.get()
    if (!previous.ready || previous.warning || fingerprint(next) !== fingerprint(previous))
      exhibition.set(next)
  } catch {
    if (request === revision)
      exhibition.set({ ...empty, ready: true, warning: '暂时无法读取公开摄影档案，请检查网络后重试。' })
  }
}

if (!cloud) {
  local.subscribeLocal(() => {
    const snapshot = { ...empty, ...local.localState() }
    exhibition.set(snapshot)
    administration.set(snapshot)
  })
  void local.initialize()
} else {
  void refreshPublic()
  const reload = () => {
    if (!document.hidden) void refreshPublic()
  }
  document.addEventListener('visibilitychange', reload)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) reload()
  })
  window.addEventListener('online', reload)
  window.setInterval(reload, 120000)
}

// The client and private write protocol are only loaded when entering the studio.
let studio: Studio | undefined,
  authGeneration = 0,
  subscribed = false
function forget() {
  authGeneration++
  studio = undefined
  administration.set(empty)
}
export async function refreshAdmin() {
  if (!cloud) return
  const generation = ++authGeneration
  const { client } = await import('./cloud/client')
  if (!subscribed) {
    client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') forget()
    })
    subscribed = true
  }
  const { data, error } = await client.auth.getSession()
  if (error || !data.session) {
    forget()
    return
  }
  const { loadStudio } = await import('./cloud/studio')
  try {
    const snapshot = await loadStudio()
    if (generation !== authGeneration) return
    studio = snapshot
    const { photos, people, trash, site } = snapshot
    administration.set({
      ...empty,
      ready: true,
      writable: true,
      photos,
      people,
      trash,
      settings: site?.draft ?? emptySettings,
      settingsAvailable: !!site,
      settingsPublished: !!site?.published,
      settingsPending: !!site?.pending,
    })
  } catch (e) {
    if (generation === authGeneration) {
      if (studio && !(e instanceof Error && /没有.*权限|登录已过期/.test(e.message))) {
        administration.set({
          ...administration.get(),
          writable: false,
          warning: '照片库更新失败，请点击刷新重新核对保存结果。',
        })
      } else forget()
    }
    throw e
  }
}

export async function signIn(email: string, password: string) {
  if (!cloud) throw Error('还未启用云端照片库。')
  const { client, chineseError } = await import('./cloud/client')
  const { error } = await client.auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw Error(chineseError(error))
  try {
    await refreshAdmin()
    if (!studio) throw Error('请重新登录。')
  } catch (e) {
    await signOut()
    throw e
  }
}
export async function signOut() {
  if (!cloud) return
  forget()
  const { client, authStorageKey } = await import('./cloud/client')
  // Clear the tab's persistent copy even if the auth server is unreachable.
  try {
    const { error } = await client.auth.signOut({ scope: 'local' })
    if (error) throw error
  } catch {
    sessionStorage.removeItem(authStorageKey)
    location.reload()
  }
}

async function write<T>(
  operation: (adapter: typeof import('./cloud/studio'), current: Studio) => Promise<T>,
  privateBatch = false,
): Promise<T> {
  if (privateBatch && studio && !administration.get().writable) await refreshAdmin()
  if (!studio || !administration.get().writable) throw Error('请先登录管理员账号并刷新照片库。')
  const current = studio
  // Never silently replace version stamps in an open review dialog after a
  // conflict. A new version needs a fresh review. Batches return a partial report.
  const result = await operation(await import('./cloud/studio'), current)
  // A failed refresh must not make a confirmed upload look like a failed write.
  if (studio === current) await refreshAdmin().catch(() => {})
  if (!privateBatch) await refreshPublic()
  return result
}
export async function save(change: Change): Promise<UploadReport | void> {
  if (cloud) {
    try {
      return await write((adapter, snapshot) => adapter.writeStudio(snapshot, change), 'uploads' in change)
    } catch (error) {
      // A batch stops on its first failure. Earlier photos may already be gone.
      if ('purge' in change) await refreshAdmin().catch(() => {})
      throw error
    }
  }
  if ('action' in change || 'siteAction' in change || 'newPerson' in change)
    throw Error('还未启用云端照片库。')
  if ('reset' in change) await resetLocalFilm()
  return local.saveLocal(change)
}
export async function importLocal(uploads: Upload[], settings: Settings | undefined, onProgress: Progress) {
  return write((adapter, snapshot) => adapter.saveBatch(snapshot, uploads, onProgress, { settings }), true)
}
