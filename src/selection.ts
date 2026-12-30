import { useMemo, useSyncExternalStore } from 'react'
import type { Photo } from './types'

// This is a temporary edit made by a visitor. Keep only ordered identifiers
// in this document. No browser storage, history, analytics or share tokens.
export function selectable(p: Photo) {
  return !p.homeOnly && !p.deleted && !p.pending && (!p.cloud || !!p.published)
}

type Watcher = () => void
export function selectionTray() {
  const empty: readonly string[] = []
  let order = empty
  let current: string | undefined
  let allowed: Set<string> | undefined
  const watchers = new Set<Watcher>()
  let version = 0
  const notify = () => watchers.forEach((fn) => fn())
  const read = () => (allowed ? order : empty)
  function change(ids: readonly string[]) {
    version++
    if (!current || !ids.includes(current)) {
      const previous = current ? order.indexOf(current) : 0
      current = ids[Math.min(ids.length - 1, Math.max(0, previous))]
    }
    order = ids.length ? ids : empty
    notify()
  }
  return {
    read,
    position: () => (allowed ? current : undefined),
    select(index: number) {
      const id = read()[index]
      if (id && current !== id) {
        current = id
        notify()
      }
    },
    listen: (fn: Watcher) => {
      watchers.add(fn)
      return () => {
        watchers.delete(fn)
      }
    },
    catalog(photos: Photo[] | undefined) {
      // A failed read hides the edit until a fresh catalogue confirms each
      // identifier. An actual empty catalogue withdraws every print.
      const before = read()
      if (photos) {
        const ids = new Set(photos.filter(selectable).map((p) => p.id))
        allowed = ids
        const kept = order.filter((id) => ids.has(id))
        if (kept.length !== order.length) return change(kept)
      } else allowed = undefined
      if (read() !== before) notify()
    },
    available: (id: string) => allowed?.has(id) ?? false,
    toggle(id: string) {
      if (!allowed?.has(id)) return
      const add = !order.includes(id)
      change(add ? [...order, id] : order.filter((current) => id !== current))
      return { add, count: order.length }
    },
    batch(ids: readonly string[], action: 'add' | 'remove') {
      const catalog = allowed
      if (!catalog) return
      const before = order
      const position = current
      const wanted = new Set(ids.filter((id) => catalog.has(id)))
      if (action === 'add') for (const id of before) wanted.delete(id)
      const next = action === 'add' ? [...before, ...wanted] : before.filter((id) => !wanted.has(id))
      if (next.length === before.length) return
      const signed = version + 1
      change(next)
      return {
        count: Math.abs(next.length - before.length),
        valid: () => version === signed && allowed === catalog,
        undo() {
          if (version !== signed || allowed !== catalog) return
          current = position
          change(before)
        },
      }
    },
    // The sorting desk can only arrange or put back this exact set of
    // picks. A visit to another sheet, a clear or a fresh catalogue
    // invalidates old undo/redo records, even if the length is unchanged.
    edition() {
      if (!allowed || !order.length) return
      const catalog = allowed,
        picks = new Set(order)
      let revision = version
      const valid = () => catalog === allowed && revision === version
      return {
        valid,
        apply(ids: readonly string[], focus?: string) {
          if (!valid() || new Set(ids).size !== ids.length || !ids.every((id) => picks.has(id))) return false
          if (focus && !ids.includes(focus)) return false
          revision++
          if (focus) current = focus
          change(ids.slice())
          return true
        },
      }
    },
    move(id: string, target: number) {
      const at = read().indexOf(id)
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
// A sheet, the projector and a preview of the picks share the same order.
// Leave unrelated viewers and the rest of the app asleep on a star change.
const inactive = () => undefined
export function useSelectedPhotos(photos?: Photo[]) {
  const order = useSyncExternalStore<readonly string[] | undefined>(
    tray.listen,
    photos ? tray.read : inactive,
  )
  const visible = useMemo(() => photos && new Map(photos.map((p) => [p.id, p])), [photos])
  return useMemo(
    () => (order && visible ? order.flatMap((id) => visible.get(id) ?? []) : []),
    [order, visible],
  )
}
export function useCurrentSlide() {
  return useSyncExternalStore(tray.listen, tray.position)
}
