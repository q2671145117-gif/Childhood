import { memo, useEffect, useRef } from 'react'
import './lightAir.css'

// Two depths of drifting pollen, with a small flare opposite the pointer.
// Move the two planes instead of sampling or repainting the photograph.
export const LightAir = memo(function LightAir() {
  const field = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = field.current!
    const parent = node.parentElement!
    const fine = matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)')
    let frame = 0
    const reset = () => {
      cancelAnimationFrame(frame)
      node.style.removeProperty('--wind-x')
      node.style.removeProperty('--wind-y')
      node.removeAttribute('data-lit')
    }
    function gaze(e: PointerEvent) {
      if (!fine.matches || parent.hasAttribute('data-print') || e.pointerType !== 'mouse') return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        node.style.setProperty('--wind-x', String(0.5 - e.clientX / innerWidth))
        node.style.setProperty('--wind-y', String(0.5 - e.clientY / innerHeight))
        node.toggleAttribute('data-lit', true)
      })
    }
    parent.addEventListener('pointermove', gaze, { passive: true })
    parent.addEventListener('pointerleave', reset)
    fine.addEventListener('change', reset)
    return () => {
      parent.removeEventListener('pointermove', gaze)
      parent.removeEventListener('pointerleave', reset)
      fine.removeEventListener('change', reset)
      cancelAnimationFrame(frame)
    }
  }, [])
  return (
    <div ref={field} className="light-air" aria-hidden>
      {[1, 2].map((depth) => (
        <div key={depth}>
          {Array.from({ length: depth === 1 ? 16 : 9 }, (_, i) => (
            <i
              key={i}
              style={{
                left: ((i * 73.1 + depth * 36) % 103) + '%',
                top: ((i * i * 9.9 + i * 22.47 + depth * 7) % 104) + '%',
                animationDuration: 10 + (((i + depth) * 3.35) % 9) + 's',
                animationDelay: -i * 3.51 - depth * 2 + 's',
              }}
            />
          ))}
        </div>
      ))}
      <span />
      <span />
      <span />
    </div>
  )
})
