import { seasonFor, Verge, Weather } from './Seasons'
import { memo, useLayoutEffect, useRef } from 'react'
import './coast.css'

const flights = [
  [0, 28, 40],
  [51, 8, 31],
  [96, 35, 25],
  [139, 42, 21],
  [166, 20, 18],
]
function Wires() {
  return (
    <svg viewBox="0 0 1660 640" preserveAspectRatio="none" fill="none">
      <g stroke="#483e38" strokeWidth="1.64">
        <path d="M-854 81Q-24 192 806 81Q1636 192 2466 81M-806 80Q24 149 854 80Q1684 149 2514 80M-829 135Q1 270 831 135Q1661 270 2491 135" />
        <path d="M802 94L830 122L859 94M805 151L830 180L857 151" strokeWidth="3" />
      </g>
      <path d="M825 56H835L838 640H822Z" fill="#423a38" />
      <path d="M825 56V640" stroke="#ecb464" strokeWidth="2" />
      <path d="M806 94V79M854 94V79M831 148V135" stroke="#4e4b48" strokeWidth="5" />
      <path d="M798 94H862M800 149H860" stroke="#504440" strokeWidth="7" />
    </svg>
  )
}

function Gulls() {
  return (
    <svg className="coast-gulls" viewBox="0 0 190 60" fill="currentColor">
      {flights.map(([x, y, w]) => (
        <g key={x} transform={'translate(' + x + ' ' + y + ') scale(' + w / 50 + ')'}>
          <path
            d="M0 3C5 -1 17 -3 25 7Q40 2 50 11Q36 5 27 11L25 13L22 11Q15 1 0 3Z"
            style={{ animationDelay: -x / 82 + 's' }}
          />
        </g>
      ))}
    </svg>
  )
}

// Move the texture layers on the compositor. Every repeating surface is
// exactly two periods wide. Accelerating the existing timeline avoids a
// jump to the origin when a train starts, stops or the reader changes day.
export const Coast = memo(function Coast({
  moving,
  passing,
  month,
}: {
  moving: boolean
  passing: number
  month: number
}) {
  const season = seasonFor(month)
  const place = useRef<HTMLDivElement>(null)
  const station = useRef(passing)
  const rate = useRef<number | null>(null)
  useLayoutEffect(() => {
    const scene = place.current!
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => {
      const arrived = station.current !== passing
      station.current = passing
      if (motion.matches) return
      const layers = Array.from(scene.querySelectorAll<HTMLElement>('.coast-travel'))
      const tracks = layers
        .flatMap((layer) => layer.getAnimations())
        .filter((animation) => 'animationName' in animation && animation.animationName === 'coast-roll')
      const cruising = moving ? 1 : 0.085
      const initial = rate.current ?? cruising
      const start = performance.now()
      let request = 0
      let last = -Infinity
      const change = (at: number) => {
        const t = Math.max(0, Math.min(1, (at - start) / 1750))
        if ((arrived || initial !== cruising) && t < 1) request = requestAnimationFrame(change)
        // Let the compositor interpolate positions. Adjusting its speed
        // at 24 Hz is sufficient even on high refresh rate displays.
        if (at - last < 1000 / 24 && t < 1) return
        last = at
        const glide = 1 - (1 - t) ** 3
        const pace = initial + (cruising - initial) * glide + (arrived ? 10 * t * (1 - t) ** 3 : 0)
        rate.current = t === 1 ? cruising : pace
        for (const a of tracks) {
          if (typeof a.updatePlaybackRate === 'function') a.updatePlaybackRate(rate.current)
          else a.playbackRate = rate.current
        }
      }
      change(start)
      return () => cancelAnimationFrame(request)
    }
    let clear = update()
    const media = () => {
      clear?.()
      clear = update()
    }
    motion.addEventListener('change', media)
    return () => {
      clear?.()
      motion.removeEventListener('change', media)
    }
  }, [moving, passing])
  return (
    <div className="coast" ref={place} data-season={season} aria-hidden>
      <div className="coast-dusk" />
      <div className="coast-stars">
        <i />
      </div>
      <div className="coast-clouds coast-drift" />
      <div className="coast-hills coast-travel" />
      <div className="coast-sea">
        <div className="coast-water coast-drift" />
        <div className="coast-reflection" />
      </div>
      <div className="coast-sun" />
      <div className="coast-moon" />
      <div className="coast-bay coast-travel">
        <div className="coast-village" />
        <i />
        <i />
      </div>
      <Gulls />
      <div className="coast-film" />
      <div className="coast-glow" />
      <div className="coast-poles coast-travel">
        <Wires />
        <Wires />
      </div>
      <Verge season={season} />
      <Weather />
      <div className="coast-glass" />
    </div>
  )
})
