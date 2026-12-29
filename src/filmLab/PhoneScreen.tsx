import { useLayoutEffect, useRef, type RefObject, type ReactNode } from 'react'
import { drawFrame, type Camera } from './framing'
import type { Clip } from './clip'
import { followFrame, tint } from './monitor'

// In twin view the monitor stays the only player. This small, transient
// canvas shows the same frame in a phone aperture. No second Blob URL,
// readback, recording or independent playback clock is needed.
type Props = {
  source: RefObject<HTMLVideoElement | null>
  home: boolean
  density: number
  crop?: Camera
  clip: Clip | null
  unavailable: () => void
  children: ReactNode
}

export function PhoneScreen({ source, home, density, unavailable, children, crop, clip }: Props) {
  const plate = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const player = source.current!
    const sheet = plate.current!
    const ctx = sheet.getContext('2d')
    if (!ctx) return unavailable()
    const leave = home ? tint(sheet, player, crop, clip) : null
    const draw = () => {
      const w = crop?.width ?? player.videoWidth,
        h = crop?.height ?? player.videoHeight
      if (!w || !h) return
      const scale = Math.min(1, 640 / Math.max(w, h))
      const width = Math.max(1, Math.round(w * scale))
      const height = Math.max(1, Math.round(h * scale))
      if (sheet.width !== width || sheet.height !== height) {
        sheet.width = width
        sheet.height = height
      }
      try {
        drawFrame(ctx, player, crop, clip)
      } catch {
        unavailable()
      }
    }
    sheet.addEventListener('contextlost', unavailable)
    const stop = followFrame(player, draw, () => ctx.clearRect(0, 0, sheet.width, sheet.height))
    return () => {
      stop()
      leave?.()
      sheet.removeEventListener('contextlost', unavailable)
      sheet.width = sheet.height = 0
    }
  }, [source, home, unavailable, crop, clip])

  return (
    <div className="film-window film-pocket" aria-hidden data-paper={!home || undefined}>
      <canvas ref={plate} className="film-reflection" style={{ opacity: density }} />
      {children}
    </div>
  )
}
