import { useLayoutEffect, useRef, useState } from 'react'
import { Scan } from 'lucide-react'
import { hasMeteredProof, useExposure } from './Proof'
import { sceneStyle } from './scene'
import type { Photo } from './types'

type ExposureProps = {
  photo: Photo
  requested: boolean
  lit: boolean
  leaving: boolean
  expose: (id: string) => void
  fail: (id: string) => void
}

// A decoded slide can be in the next slot, on the wall, or fading away.
// Reuse that very element when the clock expires or a reader reverses a
// dissolve. Never let the next slot publish its title or interrupt a hold.
export function Exposure({ photo, requested, lit, leaving, expose, fail }: ExposureProps) {
  const [proof, downsize] = useState(false)
  const { anonymous, srcSet, retry } = useExposure(photo)
  const [status, report] = useState<'ready' | 'failed'>()
  useLayoutEffect(() => {
    if (!requested || lit || !status) return
    if (status === 'ready') expose(photo.id)
    else fail(photo.id)
  }, [requested, lit, status, photo.id])
  const format = photo.width / photo.height
  return (
    <span
      className="projected-slide"
      style={sceneStyle({ '--format': format })}
      data-visible={lit}
      data-leaving={leaving}
      aria-hidden={!lit}
    >
      <img
        alt={lit ? photo.title : ''}
        data-print-source={lit ? photo.id : undefined}
        data-lit={lit}
        draggable={false}
        crossOrigin={(proof ? hasMeteredProof(photo) : anonymous) ? 'anonymous' : undefined}
        src={proof ? photo.thumb : photo.src}
        srcSet={proof ? undefined : srcSet}
        sizes={'min(90vw,' + Math.ceil(65 * format) + 'vh)'}
        decoding="async"
        onLoad={async ({ currentTarget: img }) => {
          try {
            await img.decode()
          } catch {
            if (!img.naturalWidth) return
          }
          if (img.isConnected) report('ready')
        }}
        onError={({ currentTarget: img }) => {
          if (!img.isConnected) return
          if (!proof && anonymous) retry()
          else if (!proof && photo.src !== photo.thumb) downsize(true)
          else report('failed')
        }}
      />
      <Scan aria-hidden />
    </span>
  )
}

// The beam travels from the projector's lens to the actual edge of
// the print. On phones the projector is below the screen, not beside it.
export function Beam({ id }: { id?: string }) {
  const cone = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = cone.current!
    const stage = el.parentElement!
    const light = stage.querySelector('.slide-lamp')!
    const photo =
      stage.querySelector('.projected-slide[data-visible=true]') ??
      stage.querySelector('.screen-proof, .screen-leader')
    if (!photo) return

    function aim() {
      const area = el.getBoundingClientRect()
      const { left, top, width, height } = light.getBoundingClientRect()
      const box = photo!.getBoundingClientRect()
      const below = matchMedia('(max-aspect-ratio: 0.91)').matches
      const x = left + (width * 43) / 426 - area.left
      const y = top + (height * 168) / 255 - area.top
      const r = width * 0.043
      const x1 = (below ? box.left : box.right) - area.left
      const y1 = (below ? box.bottom : box.top) - area.top
      const x2 = box.right - area.left,
        y2 = box.bottom - area.top
      const d = Math.max(Math.hypot(x - x1, y - y1), Math.hypot(x - x2, y - y2))
      const props = {
        x,
        y,
        x1,
        y1,
        x2,
        y2,
        d,
        rx: below ? r : 0,
        ry: below ? 0 : r,
      }
      for (const [key, value] of Object.entries(props)) el.style.setProperty('--' + key, value + 'px')
    }
    aim()
    const observer = new ResizeObserver(aim)
    for (const target of [stage, light, photo]) observer.observe(target)
    return () => observer.disconnect()
  }, [id])
  return (
    <div ref={cone} className="wall-beam" aria-hidden>
      <div className="beam-light" />
      <div className="lamp-air">
        <div className="gate-light" key={id} />
        {Array.from({ length: 23 }, (_, i) => (
          <i
            key={i}
            style={sceneStyle({
              '--i': i,
              '--t': 0.08 + ((i * 17) % 84) / 100,
              '--u': ((i * 31) % 97) / 100,
              '--diameter': 1.05 + ((i * 17) % 9) * 0.22 + 'px',
              '--lift': 13 + ((i * 23) % 34) + 'px',
              '--float': ((i * 13) % 37) - 18 + 'px',
            })}
          />
        ))}
      </div>
    </div>
  )
}
