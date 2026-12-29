import { useLayoutEffect, useRef, type RefObject } from 'react'
import { clamp } from '../../useTrack'
import { coast, breeze, type Scene, type Framing } from './scene'

type Props = {
  art: Scene
  view: Framing
  moment: RefObject<number>
  steer: (value: number) => void
  unavailable: () => void
  still: boolean
}
type Grip = { id: number; x: number; origin: number; width: number }

export function Lens({ view, art, moment, steer, unavailable, still }: Props) {
  const wash = useRef<HTMLCanvasElement>(null)
  const veil = useRef<HTMLCanvasElement>(null)
  const sight = useRef<HTMLElement>(null)
  const grip = useRef<Grip | null>(null)
  const current = useRef(view)
  useLayoutEffect(() => {
    const canvas = wash.current!
    const overlay = veil.current!
    const ground = canvas.getContext('2d')
    const air = overlay.getContext('2d')
    if (!ground || !air) {
      unavailable()
      return
    }
    current.current = view
    const width = view.portrait ? 768 : 1152
    const height = view.portrait ? 1152 : 768
    if (canvas.width !== width) {
      canvas.width = overlay.width = width
      canvas.height = overlay.height = height
      for (const ctx of [ground, air]) ctx.setTransform(height / 1000, 0, 0, height / 1000, 0, 0)
    }
    try {
      coast(ground, art, view)
      air.clearRect(0, 0, 1600, 1000)
      breeze(air, art, view, moment.current)
    } catch {
      unavailable()
    }
  }, [view, art])
  useLayoutEffect(() => {
    const canvas = veil.current!
    const ctx = canvas.getContext('2d')
    if (!ctx || still) return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    let job = 0,
      last = 0
    const tick = (at: number) => {
      if (at - last >= 1000 / 24 - 1) {
        if (last) moment.current += Math.min(100, at - last) / 1000
        last = at
        ctx.clearRect(0, 0, 1600, 1000)
        breeze(ctx, art, current.current, moment.current)
      }
      job = requestAnimationFrame(tick)
    }
    const resume = () => {
      cancelAnimationFrame(job)
      last = 0
      if (!document.hidden && !motion.matches) job = requestAnimationFrame(tick)
    }
    motion.addEventListener('change', resume)
    document.addEventListener('visibilitychange', resume)
    resume()
    return () => {
      cancelAnimationFrame(job)
      motion.removeEventListener('change', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [art, moment, still])
  return (
    <div
      className="card-lens"
      role="img"
      aria-label={view.night ? '灯塔、星空与海面' : '日光照在海面和山间'}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || still) return
        const el = e.currentTarget,
          r = el.getBoundingClientRect()
        el.setPointerCapture(e.pointerId)
        grip.current = { id: e.pointerId, x: e.clientX, origin: view.focus, width: r.width }
        const focus = sight.current!
        focus.style.left = clamp(e.clientX - r.left, 42, r.width - 42) + 'px'
        focus.style.top = clamp(e.clientY - r.top, 42, r.height - 42) + 'px'
        focus.getAnimations().forEach((a) => a.cancel())
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
          focus.animate(
            [
              { opacity: 1, transform: 'scale(1.7)' },
              { opacity: 1, transform: 'none', offset: 0.35 },
              { opacity: 0 },
            ],
            { duration: 810 },
          )
      }}
      onPointerMove={(e) => {
        const g = grip.current
        if (!g || e.pointerId !== g.id || still) return
        steer(g.origin + ((g.x - e.clientX) / g.width) * 65.35)
      }}
      onLostPointerCapture={() => {
        grip.current = null
      }}
      onPointerCancel={() => {
        grip.current = null
      }}
    >
      <canvas ref={wash} />
      <canvas ref={veil} />
      <i className="card-reticle" ref={sight} />
      <span className="card-guides" />
    </div>
  )
}
