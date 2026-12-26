import { createElement, lazy, type ComponentType } from 'react'
import { canPrefetch } from './network'

// Read a prepared room synchronously. A React.lazy wrapper around a second
// import would suspend its first render even if the file was in memory.
function room<P extends object>(load: () => Promise<ComponentType<P>>) {
  let pending: Promise<ComponentType<P>> | undefined
  let loaded: ComponentType<P> | undefined
  const prepare = () => (pending ??= load().then((module) => (loaded = module)))
  // Direct loads can arrive before the module. Use React's own lazy
  // boundary in that case, sharing the same in-flight promise.
  const Loading = lazy(() => prepare().then((Component) => ({ default: Component })))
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
    if (!(el instanceof Element) || !el.closest('main button')?.querySelector('img[data-print-source]'))
      return
    remove()
    void Viewer.prepare().catch(() => undefined)
  }
  const names = ['pointerover', 'pointerdown', 'focusin']
  const remove = () => names.forEach((name) => document.removeEventListener(name, intent, true))
  names.forEach((name) => document.addEventListener(name, intent, { passive: true, capture: true }))
  return remove
}

export const Home = room(() => import('./Home').then((m) => m.Home))
export const Gallery = room(() => import('./Gallery').then((m) => m.Gallery))
export const Archive = room(() => import('./Archive').then((m) => m.Archive))
export const Growth = room(() => import('./Growth').then((m) => m.default))
export const Future = room(() => import('./Future').then((m) => m.default))
export const Screening = room(() => import('./Screening').then((m) => m.default))
export const Find = room(() => import('./Find').then((m) => m.default))
export const PassageGallery = room(() => import('./PassageGallery').then((m) => m.default))
export const LightHall = room(() => import('./LightHall').then((m) => m.default))
export const DryingLine = room(() => import('./DryingLine').then((m) => m.default))
export const ColorStudy = room(() => import('./ColorStudy').then((m) => m.default))
export const PhotoWall = room(() => import('./PhotoWall').then((m) => m.default))
export const Spreads = room(() => import('./Spreads').then((m) => m.default))
export const Contact = room(() => import('./Contact').then((m) => m.default))
export const Orbit = room(() => import('./Orbit').then((m) => m.default))
export const LightTable = room(() => import('./LightTable').then((m) => m.default))
export const Day = room(() => import('./Day').then((m) => m.default))
export const Annual = room(() => import('./Annual').then((m) => m.default))

// Load the frame, chosen presentation and public catalogue concurrently.
// In particular, a shared link to a print should not need the home timeline.
type Room = { prepare: () => Promise<unknown> }
const chapter = new Map<string, Room>([
  ['', Home],
  ['teacher', Gallery],
  ['kids', Gallery],
  ['dates', Archive],
  ['growth', Growth],
  ['future', Future],
  ['find', Find],
  ['screening', Screening],
])
const interior = new Map<string, Room>([
  ['teacher', LightHall],
  ['teacher/spreads', Spreads],
  ['teacher/passage', PassageGallery],
  ['teacher/index', Contact],
  ['kids', DryingLine],
  ['kids/wall', PhotoWall],
  ['kids/colors', ColorStudy],
  ['kids/passage', PassageGallery],
  ['kids/index', Contact],
  ['dates', Orbit],
  ['dates/year', Annual],
])
export async function prepare(path: string, direct = false) {
  if (!direct && !canPrefetch()) return
  const name = path.replace(/^#\/?/, '')
  const frame = chapter.get(name.split('/')[0])
  const display = /^dates\/\d{4}-\d\d-\d\d\/duet$/.test(name)
    ? LightTable
    : /^dates\/\d{4}-\d\d-\d\d$/.test(name)
      ? Day
      : interior.get(name)
  // The matching room rethrows the rejection inside the page boundary.
  await Promise.all([frame?.prepare(), display?.prepare()]).catch(() => undefined)
}
