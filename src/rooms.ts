import { lazy } from 'react'
import { canPrefetch } from './network'

// Load the frame, chosen presentation and public catalogue concurrently.
// In particular, a shared link to a print should not need the home timeline.
const home = () => import('./Home')
const gallery = () => import('./Gallery')
const dates = () => import('./Archive')
const growth = () => import('./Growth')
const future = () => import('./Future')
const finder = () => import('./Find')
const light = () => import('./LightHall')
const air = () => import('./DryingLine')
const colors = () => import('./ColorStudy')
const wall = () => import('./PhotoWall')
const spreads = () => import('./Spreads')
const contact = () => import('./Contact')
const orbit = () => import('./Orbit')
const annual = () => import('./Annual')

export const Home = lazy(() => home().then(({ Home }) => ({ default: Home })))
export const Gallery = lazy(() => gallery().then(({ Gallery }) => ({ default: Gallery })))
export const Archive = lazy(() => dates().then(({ Archive }) => ({ default: Archive })))
export const Growth = lazy(growth)
export const Future = lazy(future)
export const Find = lazy(finder)
export const LightHall = lazy(light)
export const DryingLine = lazy(air)
export const ColorStudy = lazy(colors)
export const PhotoWall = lazy(wall)
export const Spreads = lazy(spreads)
export const Contact = lazy(contact)
export const Orbit = lazy(orbit)
export const Annual = lazy(annual)

type Load = () => Promise<unknown>
const chapter = new Map<string, Load>([
  ['', home],
  ['teacher', gallery],
  ['kids', gallery],
  ['dates', dates],
  ['growth', growth],
  ['future', future],
  ['find', finder],
])
const interior = new Map<string, Load>([
  ['teacher', light],
  ['teacher/spreads', spreads],
  ['teacher/index', contact],
  ['kids', air],
  ['kids/wall', wall],
  ['kids/colors', colors],
  ['kids/index', contact],
  ['dates', orbit],
  ['dates/year', annual],
])
const started = new Set<Load>()
export function prepare(path: string, direct = false) {
  if (!direct && !canPrefetch()) return
  const name = path.replace(/^#\/?/, '')
  const room = chapter.get(name.split('/')[0])
  for (const load of [room, interior.get(name)]) {
    if (!load || started.has(load)) continue
    started.add(load)
    void load().catch(() => started.delete(load))
  }
}
