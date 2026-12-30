import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { Photo } from '../types'

export function mountedPhoto(table: HTMLElement | null, index: number) {
  return table?.querySelector<HTMLImageElement>('[data-slide="' + index + '"] img')
}

// Copy an already decoded thumbnail on the light table to the working
// glass. Never read back its pixels and wipe the glass on each change.
export function useMounted(
  item: Photo | undefined,
  from: number,
  table: RefObject<HTMLElement | null>,
  size = 288,
) {
  const target = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const el = target.current
    const img = mountedPhoto(table.current, from)
    if (!item || !img || !el) return
    const draw = () => {
      if (
        !img.naturalWidth ||
        !img.naturalHeight ||
        !img.isConnected ||
        img.src !== new URL(item.thumb, document.baseURI).href
      )
        return
      const m = Math.min(size / img.naturalWidth, (size * 0.75) / img.naturalHeight)
      el.width = Math.round(m * img.naturalWidth) || 1
      el.height = Math.round(m * img.naturalHeight) || 1
      try {
        const ctx = el.getContext('2d')
        if (!ctx) return
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(img, 0, 0, el.width, el.height)
        if (!ctx.isContextLost?.()) el.setAttribute('data-lit', '')
      } catch {
        /* The date and source still identify the slot. */
      }
    }
    draw()
    img.addEventListener('load', draw)
    return () => {
      img.removeEventListener('load', draw)
      el.removeAttribute('data-lit')
      el.width = 0
    }
  }, [item, from, table, size])

  return target
}
