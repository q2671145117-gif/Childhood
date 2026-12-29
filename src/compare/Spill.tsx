import { useLayoutEffect, useRef } from 'react'
import type { Photo } from '../types'

type Props = {
  image?: HTMLImageElement
  waiting: boolean
  photo: Photo
  roll: Photo[]
}

// Let the colour just outside the two prints fall on the glass. Keep
// only a six by five tint, never a detached image, while turning the
// roll. Even that tint is cleared at once on withdrawal or a failed load.
export function Spill({ image, waiting, photo, roll }: Props) {
  const palette = useRef<HTMLCanvasElement>(null)
  const previous = useRef<Photo | undefined>(undefined)
  useLayoutEffect(() => {
    const canvas = palette.current!
    if (!image && waiting && previous.current && roll.includes(previous.current)) return
    previous.current = undefined
    canvas.removeAttribute('data-lit')
    canvas.width = 6
    if (!image?.naturalWidth) return
    try {
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      previous.current = photo
      canvas.setAttribute('data-lit', '')
    } catch {
      // The plain matte also works with canvas disabled.
    }
  }, [image, waiting, photo, roll])
  return <canvas className="compare-spill" ref={palette} width={6} height={5} aria-hidden />
}
