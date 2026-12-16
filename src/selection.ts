import { useSyncExternalStore } from 'react'
import type { Photo } from './types'

// This is a temporary edit made by a visitor. Keep only ordered identifiers
// in this document. No browser storage, history, analytics or share tokens.
type Watcher = () => void
export function selectionTray() {
  let order: readonly string[] = []
  let current: string | undefined
  let allowed = new Set<string>()
  const watchers = new Set<Watcher>()
  function change(ids: string[]) {
    if (!current || !ids.includes(current)) {
      const previous = current ? order.indexOf(current) : 0
      current = ids[Math.min(ids.length - 1, Math.max(0, previous))]
    }
    order = ids
    watchers.forEach((fn) => fn())
  }
  return {
    read: () => order,
    position: () => current,
    select(index: number) {
      if (order[index] && current !== order[index]) {
        current = order[index]
        watchers.forEach((fn) => fn())
      }
    },
    listen: (fn: Watcher) => {
      watchers.add(fn)
      return () => {
        watchers.delete(fn)
      }
    },
    catalog(photos: Photo[]) {
      allowed = new Set(
        photos
          .filter((p) => !p.homeOnly && !p.deleted && !p.pending && (!p.cloud || p.published))
          .map((p) => p.id),
      )
      const kept = order.filter((id) => allowed.has(id))
      if (kept.length !== order.length) change(kept)
    },
    available: (id: string) => allowed.has(id),
    toggle(id: string) {
      if (!allowed.has(id)) return
      const add = !order.includes(id)
      change(add ? [...order, id] : order.filter((current) => id !== current))
      return { add, count: order.length }
    },
    move(id: string, target: number) {
      const at = order.indexOf(id)
      if (at < 0 || target < 0 || target >= order.length || target === at || !Number.isInteger(target)) return
      const items = order.slice()
      items.splice(at, 1)
      items.splice(target, 0, id)
      change(items)
    },
    clear: () => change([]),
  }
}
export const tray = selectionTray()
export function useSelection() {
  return useSyncExternalStore(tray.listen, tray.read)
}
export function useCurrentSlide() {
  return useSyncExternalStore(tray.listen, tray.position)
}
