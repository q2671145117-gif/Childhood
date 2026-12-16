import { useEffect, useState } from 'react'
import type { Photo } from './types'
import { extract, type Pigments } from './pigment'
import { canPrefetch } from './network'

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
function read(photo: Photo, signal: AbortSignal) {
  return new Promise<Pigments | null>((resolve) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.decoding = 'async'
    const finish = (p: Pigments | null) => {
      signal.removeEventListener('abort', abort)
      clearTimeout(timer)
      image.onload = image.onerror = null
      resolve(p)
    }
    function abort() {
      finish(null)
      image.removeAttribute('src')
    }
    signal.addEventListener('abort', abort, { once: true })
    const timer = window.setTimeout(abort, 14000)
    image.onload = () => {
      try {
        finish(measure(image))
      } catch {
        finish(null)
      }
    }
    image.onerror = () => finish(null)
    image.src = photo.thumb
  })
}

// Cancellation is per sheet. Closing the room, changing the author or a
// refreshed public catalog disposes of both the queue and its pixel buffer.
export function usePigments(photos: Photo[], group: number[], first: number) {
  const [index, update] = useState<Index>(new Map())
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const queue = [first, ...group.filter((i) => i !== first)]
    const seen: Index = new Map()
    update(new Map())
    let frame = 0
    async function worker() {
      while (!signal.aborted && queue.length) {
        const photo = photos[queue.shift()!]
        const palette = await read(photo, signal)
        if (signal.aborted) return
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
      cancelAnimationFrame(frame)
    }
  }, [photos, group, first])
  return index
}
