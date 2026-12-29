import type { Person, Photo } from '../types'

type Catalogue = { photos: Photo[]; people: Person[] }

// Compare projected JSON without building two full strings on the UI thread.
// Preserve array order and distinguish missing keys from null or undefined.
// A pathological nesting depth only costs an extra render, never a stale view.
function equal(a: unknown, b: unknown, depth = 0): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || depth >= 60) return false
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!equal(a[i], b[i], depth + 1)) return false
    return true
  }
  if (Array.isArray(b)) return false
  const left = a as Record<string, unknown>,
    right = b as Record<string, unknown>
  const names = Object.keys(left)
  if (names.length !== Object.keys(right).length) return false
  for (const key of names)
    if (!Object.hasOwn(right, key) || !equal(left[key], right[key], depth + 1)) return false
  return true
}

// This runs only *after* each fresh response passes projectPublicArchive.
// A publication or consent can expire even when every response byte is identical.
// Every photograph references an album and public people shared by the catalogue.
export function sameCatalogue(a: Catalogue, b: Catalogue) {
  if (a.photos.length !== b.photos.length || !equal(a.people, b.people)) return false
  let albumA: Photo['album'], albumB: Photo['album']
  for (let i = 0; i < a.photos.length; i++) {
    const left = a.photos[i],
      right = b.photos[i]
    if (left.id !== right.id || !equal(left.metadata, right.metadata)) return false
    if (left.album !== albumA || right.album !== albumB) {
      if (!equal(left.album, right.album)) return false
      albumA = left.album
      albumB = right.album
    }
  }
  return true
}
