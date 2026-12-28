import { useEffect, useMemo, useState } from 'react'
import type { Photo } from './types'
import { extract, type Pigments } from './pigment'
import { canPrefetch } from './network'
import { noteProof } from './Proof'

type Index = Map<string, Pigments | null>
function measure(image: HTMLImageElement): Pigments | null {
  const paper = document.createElement('canvas')
  // A 48×48 study, never an original-size canvas. Coordinates stay normalized.
  paper.width = paper.height = 48
  const ctx = paper.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.fillStyle = '#faf9f5'
  ctx.fillRect(0, 0, 48, 48)
  ctx.drawImage(image, 0, 0, 48, 48)
  const pixels = ctx.getImageData(0, 0, 48, 48)
  return { pixels, palette: extract(pixels) }
}
function read(image: HTMLImageElement, signal: AbortSignal) {
  return new Promise<Pigments | null>((resolve) => {
    const finish = (p: Pigments | null) => {
      signal.removeEventListener('abort', skip)
      clearTimeout(timer)
      image.removeEventListener('load', ready)
      image.removeEventListener('error', skip)
      resolve(p)
    }
    const skip = () => finish(null)
    const ready = () => {
      try {
        finish(measure(image))
      } catch {
        finish(null)
      }
    }
    signal.addEventListener('abort', skip, { once: true })
    const timer = window.setTimeout(skip, 14000)
    image.addEventListener('load', ready)
    image.addEventListener('error', skip)
    image.loading = 'eager'
    if (image.complete) image.naturalWidth ? ready() : skip()
  })
}

function prepare() {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.draggable = false
  image.decoding = 'async'
  image.loading = 'lazy'
  image.alt = ''
  image.onerror = () => {
    // An opaque response may still be displayed, but it cannot supply a colour.
    if (image.hasAttribute('crossorigin')) {
      image.removeAttribute('crossorigin')
      image.src = image.src
    }
  }
  return image
}

// Cancellation is per sheet. Closing the room, changing the author or a
// refreshed public catalog disposes of both the queue and its pixel buffer.
export function usePigments(photos: Photo[], group: number[]) {
  const prints = useMemo(() => new Map(group.map((i) => [photos[i], prepare()])), [photos, group])
  const [index, update] = useState<Index>(new Map())
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    for (const [photo, image] of prints) image.src = photo.thumb
    const queue = [...prints.keys()]
    const selected = queue.findIndex((photo) => prints.get(photo)?.hasAttribute('data-print-source'))
    if (selected > 0) queue.unshift(...queue.splice(selected, 1))
    const seen: Index = new Map()
    update(new Map())
    let frame = 0
    async function worker() {
      while (!signal.aborted && queue.length) {
        const photo = queue.shift()!
        const image = prints.get(photo)!
        const palette = await read(image, signal)
        if (signal.aborted) return
        if (image.crossOrigin === 'anonymous' && image.naturalWidth) noteProof(photo)
        seen.set(photo.thumb, palette)
        if (!frame)
          frame = requestAnimationFrame(() => {
            update(new Map(seen))
            frame = 0
          })
      }
    }
    for (let i = 0; i < (canPrefetch() ? 3 : 1); i++) void worker()
    return () => {
      controller.abort()
      for (const image of prints.values()) if (!image.complete) image.removeAttribute('src')
      cancelAnimationFrame(frame)
    }
  }, [prints])
  return { index, prints }
}
