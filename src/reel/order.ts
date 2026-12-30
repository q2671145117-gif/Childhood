import type { Photo } from '../types'
import type { selectionTray } from '../selection'

type Subject = Pick<Photo, 'id' | 'date' | 'category'>
export type Sequence = 'old' | 'recent' | 'mix' | 'backwards' | 'shuffle'
type Picks = ReturnType<typeof selectionTray>
type Entry = { ids: readonly string[]; focus: string | undefined; why: string }

export function moveItem<T>(list: readonly T[], from: number, to: number) {
  if (![from, to].every((i) => Number.isInteger(i) && i >= 0 && i < list.length) || from === to) return list
  const a = list.slice()
  a.splice(from, 1)
  a.splice(to, 0, list[from])
  return a
}
export function same<T>(a: readonly T[], b: readonly T[]) {
  return a.length === b.length && a.every((value, i) => value === b[i])
}
export function arranged<T extends Subject>(
  photos: readonly T[],
  mode: Sequence,
  random: () => number = Math.random,
): T[] {
  if (mode === 'backwards') return photos.slice().reverse()
  if (mode === 'shuffle') {
    const out = photos.slice()
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    if (out.length > 1 && same(out, photos)) out.push(out.shift()!)
    return out
  }
  if (mode === 'mix') {
    // Alternate the two viewpoints, preserving the photographer order
    // within each queue. No dates or relationships are inferred.
    const a = photos.filter((p) => p.category === photos[0].category)
    const b = photos.filter((p) => p.category !== photos[0].category)
    const out: T[] = []
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (i < a.length) out.push(a[i])
      if (i < b.length) out.push(b[i])
    }
    return out
  }
  const direction = mode === 'old' ? 1 : -1
  return photos.slice().sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -direction : direction))
}

// Lifetime is the open projection room. Keep only bounded references to
// immutable identifier lists. Never retain the Photo or an image element.
export function orderHistory(picks: Picks) {
  const before: Entry[] = [],
    after: Entry[] = []
  let desk: ReturnType<Picks['edition']>
  const take = (why: string): Entry => ({ ids: picks.read(), focus: picks.position(), why })
  const remember = (ids: readonly string[], why: string, focus?: string) => {
    if (same(ids, picks.read())) return false
    if (!desk?.valid()) {
      desk = picks.edition()
      before.length = after.length = 0
    }
    const prev = take(why)
    if (!desk?.apply(ids, focus)) return false
    before.push(prev)
    if (before.length > 24) before.shift()
    after.length = 0
    return true
  }
  return {
    get undo() {
      return desk?.valid() ? before.at(-1)?.why : undefined
    },
    get redo() {
      return desk?.valid() ? after.at(-1)?.why : undefined
    },
    move(from: number, to: number) {
      const order = picks.read()
      return remember(moveItem(order, from, to), '移动', order[from])
    },
    remove(id: string) {
      return remember(
        picks.read().filter((k) => k !== id),
        '移出',
      )
    },
    reorder(ids: string[], why: string, focus: string) {
      const current = new Set(picks.read())
      if (ids.length !== current.size || !ids.every((id) => current.has(id))) return false
      return remember(ids, why, focus)
    },
    step(redo = false) {
      const stack = redo ? after : before
      const item = stack.at(-1)
      if (!item || !desk?.valid()) return false
      const current = take(item.why)
      if (!desk.apply(item.ids, item.focus)) return false
      stack.pop()
      ;(redo ? before : after).push(current)
      return true
    },
    clear() {
      desk = undefined
      before.length = after.length = 0
      picks.clear()
    },
  }
}
export type OrderHistory = ReturnType<typeof orderHistory>
