import type { Photo } from '../types'

// The same order, history bounds and responsive sizes apply before and
// after React starts. No media path can be derived from an unverified ID.
export function chosenCovers(photos: Photo[], ids: string[]) {
  const byId = new Map(photos.map((p) => [p.id, p]))
  return ids.map((id) => byId.get(id)).filter((p): p is Photo => !!p)
}

export function savedSlide(count: number) {
  const slide = history.state?.slide
  return Number.isInteger(slide) && slide > 0 ? Math.min(slide, count - 1) : 0
}

export function coverSizes(p: Photo) {
  return 'max(100vw, ' + Math.ceil((100 * p.width) / p.height) + 'vh)'
}

type FirstPrint = { photo: Photo; proof?: HTMLImageElement; detail: HTMLImageElement }
let prepared: FirstPrint | undefined

function discard() {
  const current = prepared
  if (!current) return
  releaseFirstPrint()
  // A detached responsive image would keep reacting to rotation.
  for (const image of [current.proof, current.detail]) {
    if (!image || image.isConnected || (image.complete && !image.naturalWidth)) continue
    image.removeAttribute('src')
    image.removeAttribute('srcset')
  }
}

export function releaseFirstPrint() {
  prepared = undefined
  window.removeEventListener('hashchange', discard)
  window.removeEventListener('pagehide', discard)
}

export function firstPrint(photo: Photo) {
  return prepared && prepared.photo === photo ? prepared : undefined
}

export function prepareFirstPrint(photos: Photo[], ids: string[]) {
  if (document.hidden || (location.hash && location.hash !== '#/') || !ids.length) return
  const chosen = chosenCovers(photos, ids)
  const photo = chosen[savedSlide(chosen.length)]
  if (!photo?.cloud) return
  const make = () => {
    // Attaching an in-flight img to a new <picture> restarts the transfer
    // in Firefox. Keep this exact pair together throughout the handoff.
    const image = new Image()
    document.createElement('picture').append(image)
    image.crossOrigin = 'anonymous'
    image.fetchPriority = 'high'
    image.draggable = false
    image.alt = ''
    return image
  }
  const detail = make()
  const proof = photo.thumb !== photo.src ? make() : undefined
  prepared = { photo, proof, detail }
  window.addEventListener('hashchange', discard)
  window.addEventListener('pagehide', discard)
  if (proof) {
    proof.className = 'cover-proof'
    proof.src = photo.thumb
  }
  detail.decoding = 'async'
  detail.sizes = coverSizes(photo)
  if (typeof photo.metadata?.srcSet === 'string') detail.srcset = photo.metadata.srcSet
  detail.src = photo.src
}

// A fresh permission check supersedes an opening which has not mounted yet.
export { discard as discardFirstPrint }
