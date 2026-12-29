import type { Photo } from './types'

export type Scope = Photo['category'] | ''
type Bookmark = {
  path: string
  author?: string
  position: number
  query: string
  day: string
  picking: boolean
  dense: boolean
  category: Scope
  focus: string
  center: string
  top: number
  width: number
  height: number
  legend: number
  count: number
}
// Each browser entry can return to its own sheet. Only an opaque handle
// goes into history, never a search string, photograph or list of results.
export const bookmarks = new Map<string, Bookmark>()
export const sheetKey = () => crypto.getRandomValues(new Uint32Array(2)).join('-')

export function rememberSheet(key: string, entry: Bookmark) {
  bookmarks.set(key, entry)
  if (bookmarks.size > 24) bookmarks.delete(bookmarks.keys().next().value!)
}

// The day wall and the finder have different row layouts. Start a new
// sheet centred on the visible photograph rather than copying scrollY.
export function daySelection(near: Photo, scope: Scope, dense: boolean) {
  const key = sheetKey()
  rememberSheet(key, {
    path: '#/find/pick',
    position: 0,
    query: '',
    day: near.date,
    picking: true,
    category: scope === near.category ? scope : '',
    dense,
    focus: near.id,
    center: near.id,
    top: 0,
    width: 0,
    height: 0,
    legend: 0,
    count: 0,
  })
  return key
}

// Both entrances (the strip and the star in the masthead) resume the
// same work. Keep modified clicks and new tabs independent.
export function followsScreenLink(event: MouseEvent, path: string) {
  return (
    !event.defaultPrevented &&
    !event.button &&
    !event.metaKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    location.hash === path &&
    !history.state?.light &&
    (event.target as Element)?.closest('a[href="#/screening"]')
  )
}

// Only an active picking session has a return path. Following the ordinary
// header link from another room, or opening a copied URL, starts fresh.
export function pickup() {
  const source = bookmarks.get(history.state?.fromPick ?? history.state?.sheetVisit)
  if (!source?.picking) return
  return {
    path: source.path,
    fork() {
      const key = sheetKey()
      // A new visit must not change results restored by Back or Forward.
      rememberSheet(key, { ...source })
      return {
        sheetVisit: key,
        author: source.author,
        position: source.position,
        sheetDense: source.dense,
      }
    },
  }
}
