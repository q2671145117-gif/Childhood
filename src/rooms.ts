import { createElement, lazy, type ComponentType } from 'react'
import { roomPlan } from './roomPlan'
import { prepareHomeAlbum } from './useHomeAlbum'
import { prepareHomeMotion } from './useHomeMotion'
import { canPrefetch } from './network'

// A prefetch on hover can fail long before a reader enters a room.
// Keep failed loads distinct from render errors and forget a rejected
// React.lazy after the fallback commits, never during suspense retries.
export class RoomUnavailable extends Error {
  reset: () => void
  constructor(cause: unknown, reset: () => void) {
    super('展厅暂时没有载入', { cause })
    this.reset = reset
  }
}

// Read a prepared room synchronously. A React.lazy wrapper around a second
// import would suspend its first render even if the file was in memory.
function room<P extends object>(load: () => Promise<ComponentType<P>>) {
  let pending: Promise<ComponentType<P>> | undefined
  let loaded: ComponentType<P> | undefined
  const prepare = () =>
    (pending ??= load().then(
      (module) => (loaded = module),
      (error: unknown) => {
        pending = undefined
        throw error
      },
    ))
  // Direct loads can arrive before the module. Use React's own lazy
  // boundary in that case, sharing the same in-flight promise.
  const defer = () =>
    lazy(async () => {
      try {
        return { default: await prepare() }
      } catch (error) {
        throw new RoomUnavailable(error, () => {
          Loading = defer()
        })
      }
    })
  let Loading = defer()
  function Room(props: P) {
    return loaded ? createElement(loaded, props) : createElement(Loading, props)
  }
  return Object.assign(Room, { prepare })
}

export const Viewer = room(() => import('./Viewer').then((m) => m.default))

// A reader reaching for a photograph gets the viewer chunk alongside it.
// No image is prefetched here, and a metered connection waits for the click.
export function anticipateViewer() {
  if (!canPrefetch()) return
  const intent = (event: Event) => {
    const el = event.target
    if (!(el instanceof Element)) return
    const button = el.closest('main button')
    if (!button) return
    if (
      !button.matches('.hero .frame-info') &&
      !(event.type === 'pointerdown' && button.matches('.hero .finder')) &&
      !button.querySelector('img[data-print-source]')
    )
      return
    remove()
    void Viewer.prepare().catch(() => undefined)
  }
  const names = ['pointerover', 'pointerdown', 'focusin']
  const remove = () => names.forEach((name) => document.removeEventListener(name, intent, true))
  names.forEach((name) => document.addEventListener(name, intent, { passive: true, capture: true }))
  return remove
}

export const Home = room(() => {
  // Warm the scroll engine for restoration, but never keep someone on
  // the shutter while it loads. The cover can fold on its own.
  const home = import('./Home').then((m) => m.Home)
  if (history.state?.y || scrollY) {
    void prepareHomeMotion()?.catch(() => undefined)
    // Home reserves the saved reading position if the album arrives late.
    if (history.state?.y > innerHeight && (location.hash || '#/') === '#/')
      void prepareHomeAlbum().catch(() => undefined)
  }
  return home
})
export const Gallery = room(() => import('./Gallery').then((m) => m.Gallery))
export const Archive = room(() => import('./Archive').then((m) => m.Archive))
export const Atlas = room(() => import('./atlas/Atlas').then((m) => m.default))
export const Growth = room(() => import('./Growth').then((m) => m.default))
export const Future = room(() => import('./Future').then((m) => m.default))
export const Screening = room(() => import('./Screening').then((m) => m.default))
export const Find = room(() => import('./Find').then((m) => m.default))
export const AdminGate = room(() => import('./AdminGate').then((m) => m.default))
export const PassageGallery = room(() => import('./PassageGallery').then((m) => m.default))
export const LightHall = room(() => import('./LightHall').then((m) => m.default))
export const DryingLine = room(() => import('./DryingLine').then((m) => m.default))
export const ColorStudy = room(() => import('./ColorStudy').then((m) => m.default))
export const PhotoWall = room(() => import('./PhotoWall').then((m) => m.default))
export const Spreads = room(() => import('./Spreads').then((m) => m.default))
export const Contact = room(() => import('./Contact').then((m) => m.default))
export const Train = room(() => import('./Train').then((m) => m.default))
export const Orbit = room(() => import('./Orbit').then((m) => m.default))
export const LightTable = room(() => import('./LightTable').then((m) => m.default))
export const Day = room(() => import('./Day').then((m) => m.default))
export const Annual = room(() => import('./Annual').then((m) => m.default))

// Load the frame, chosen presentation and public catalogue concurrently.
// In particular, a shared link to a print should not need the home timeline.
const rooms = {
  Home,
  Atlas,
  Gallery,
  Archive,
  Growth,
  Future,
  Find,
  AdminGate,
  Screening,
  LightHall,
  Spreads,
  PassageGallery,
  Contact,
  DryingLine,
  PhotoWall,
  ColorStudy,
  Orbit,
  Train,
  Annual,
  LightTable,
  Day,
}

export async function prepare(path: string, direct = false) {
  if (!direct && !canPrefetch()) return
  const name = path.replace(/^#\/?/, '')
  // A speculative read must never poison a later visit.
  const matches = roomPlan.filter(([pattern]) => pattern.test(name))
  await Promise.all(matches.map(([, key]) => rooms[key].prepare())).catch(() => undefined)
}
