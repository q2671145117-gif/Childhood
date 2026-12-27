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
      <svg className="morning-flight" viewBox="0 0 126 45" fill="currentColor" aria-hidden>
        <g transform="translate(8 24) rotate(9)">
          <path d="M0 0Q14-5 21 3Q26-9 41-11Q28-5 22 8L18 7Q13 1 0 0Z" />
        </g>
        <g transform="translate(57 13) scale(.71) rotate(-5)">
          <path d="M0-6Q12-5 21 3Q28-6 43-5Q29-2 22 8L18 7Q13 0 0-6Z" />
        </g>
        <g transform="translate(96 24) scale(.53) rotate(5)">
          <path d="M0-4Q12-5 19 2Q27-8 43-8Q29-4 21 6L18 6Q12-1 0-4Z" />
        </g>
      </svg>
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
