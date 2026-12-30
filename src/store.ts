import { useSyncExternalStore } from 'react'
import { resetLocalFilm } from './film'
import { cloud } from './cloud/environment'
import { readExhibition, discardOpening } from './cloud/arrival'
import { emptySettings } from './cloud/settings'
import { sameCatalogue } from './cloud/sameCatalogue'
import { inStudio, separateEntry } from './roomPlan'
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
  waitingForCopy?: boolean
  canMoveStorage?: boolean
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
let revision = 0
// A direct map or studio visit needs no public data. Continue refreshing
// a previously open exhibition while on the map to catch revocations.
const deferCatalogue = () =>
  inStudio() || (!exhibition.get().ready && separateEntry.test(location.hash.replace(/^#\//, '')))
let deferred = false
function unavailable() {
  exhibition.set({ ...empty, ready: true, warning: '暂时无法读取公开摄影档案，请检查网络后重试。' })
}
export async function refreshPublic() {
  if (!cloud) {
    if (exhibition.get().warning) location.reload()
    return
  }
  if (deferCatalogue()) {
    // Defer refreshes from writes, timers and network events until the
    // public site is actually opened. The private studio loads independently.
    if (!deferred) {
      deferred = true
      // A Back navigation can render the public site on popstate, before
      // hashchange. Invalidate both its snapshot and any older read now.
      ++revision
      discardOpening()
      exhibition.set(empty)
    }
    return
  }
  const request = ++revision
  try {
    const reading = await readExhibition(cloud.archive)
    const { photos, people } = await reading.catalogue
    if (request !== revision) return
    // A changed catalogue can withdraw photos, names or download rights.
    // Apply it as soon as it arrives, even if the copy is still in flight.
    // An unchanged one keeps every open room and strip in place.
    const previous = exhibition.get()
    const current = previous.ready && !previous.warning
    const changed = !current || !sameCatalogue({ photos, people }, previous)
    const ids = new Set(photos.map((p) => p.id))
    const approved = (settings: Settings) => ({
      ...settings,
      covers: settings.covers.filter((id) => ids.has(id)),
    })
    const library = changed
      ? {
          ...empty,
          photos,
          people,
          ready: true,
          waitingForCopy: !current || previous.waitingForCopy,
          settings: current ? approved(previous.settings) : emptySettings,
        }
      : previous
    // A cold deep link only needs the public photographs. The front cover
    // and the letter still wait for the curator's settings.
    if (changed) exhibition.set(library)
    const settings = approved(await reading.settings)
    if (request !== revision) return
    if (library.waitingForCopy || JSON.stringify(settings) !== JSON.stringify(library.settings))
      exhibition.set({ ...library, settings, waitingForCopy: false })
  } catch {
    if (request === revision) unavailable()
  }
}

// Visitors to the connected site never need the demo database or its write code.
async function prepareDemo() {
  const local = await import('./local')
  local.subscribeLocal(() => {
    const snapshot = { ...empty, ...local.localState() }
    exhibition.set(snapshot)
    administration.set(snapshot)
  })
  await local.initialize()
}
if (!cloud) {
  void prepareDemo().catch(() => {
    const failed = { ...empty, ready: true, warning: '本机演示库没有打开，请刷新网页重试。' }
    exhibition.set(failed)
    administration.set(failed)
  })
} else {
  void refreshPublic()
  const resume = () => {
    if (!deferred || deferCatalogue()) return
    deferred = false
    void refreshPublic()
  }
  window.addEventListener('popstate', resume)
  window.addEventListener('hashchange', resume)
  const reload = () => {
    if (!document.hidden) void refreshPublic()
  }
  document.addEventListener('visibilitychange', reload)
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) reload()
  })
  window.addEventListener('offline', () => {
    if (deferCatalogue()) return void refreshPublic()
    // A read started before disconnection cannot restore the exhibition.
    ++revision
    discardOpening()
    unavailable()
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
      canMoveStorage: site?.storage === 'copy' || site?.storage === 'oss',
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
  affectsPublic = !privateBatch,
): Promise<T> {
  if (privateBatch && studio && !administration.get().writable) await refreshAdmin()
  if (!studio || !administration.get().writable) throw Error('请先登录管理员账号并刷新照片库。')
  const current = studio
  // Never silently replace version stamps in an open review dialog after a
  // conflict. A new version needs a fresh review. Batches return a partial report.
  const result = await operation(await import('./cloud/studio'), current)
  // A failed refresh must not make a confirmed upload look like a failed write.
  // Both snapshots are independent after a confirmed commit. A draft
  // edit and a private name cannot change the visitor's catalogue.
  await Promise.all([studio === current && refreshAdmin().catch(() => {}), affectsPublic && refreshPublic()])
  return result
}
export async function save(change: Change): Promise<UploadReport | void> {
  if (cloud) {
    try {
      return await write(
        (adapter, snapshot) => adapter.writeStudio(snapshot, change),
        'uploads' in change,
        !('uploads' in change || 'settings' in change || 'newPerson' in change),
      )
    } catch (error) {
      // A batch stops on its first failure. Earlier photos may already be gone.
      if ('purge' in change) await refreshAdmin().catch(() => {})
      throw error
    }
  }
  if ('action' in change || 'siteAction' in change || 'newPerson' in change)
    throw Error('还未启用云端照片库。')
  if ('reset' in change) await resetLocalFilm()
  const { saveLocal } = await import('./local')
  return saveLocal(change)
}
export async function importLocal(uploads: Upload[], settings: Settings | undefined, onProgress: Progress) {
  return write((adapter, snapshot) => adapter.saveBatch(snapshot, uploads, onProgress, { settings }), true)
}
