import { memo, useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { sceneStyle } from '../scene'
import { cue } from '../cue'
import { interrupted } from '../useTrack'
import tall from './meadow-tall.webp'
import tallLight from './meadow-tall.avif'
import square from './meadow-square.webp'
import squareLight from './meadow-square.avif'
import wide from './meadow-wide.webp'
import wideLight from './meadow-wide.avif'
import './meadow.css'

// The only bitmap on this stage is an illustration. The existing, already
// decoded slide stays on its original wall while the landscape unfolds.
const Backcloth = memo(function Backcloth() {
  const [painted, ready] = useState(false)
  const [fallback, retry] = useState(false)
  return (
    <picture className="meadow-view" data-developed={painted || undefined}>
      {!fallback && <source media="(max-aspect-ratio: 2/3)" type="image/avif" srcSet={tallLight} />}
      <source media="(max-aspect-ratio: 2/3)" srcSet={tall} />
      {!fallback && <source media="(max-aspect-ratio: 4/3)" type="image/avif" srcSet={squareLight} />}
      <source media="(max-aspect-ratio: 4/3)" srcSet={square} />
      {!fallback && <source type="image/avif" srcSet={wideLight} />}
      {/* Keep the fallback in <picture> too. Detached <img src> starts a second
          desktop transfer on WebKit before responsive sources can be selected. */}
      <source srcSet={wide} />
      <img
        alt=""
        draggable={false}
        decoding="async"
        onLoad={() => ready(true)}
        onError={() => {
          ready(false)
          retry(true)
        }}
      />
    </picture>
  )
})

// Match the curve and the slope at each socket, including after a rotation.
// Every second lamp can be hidden without changing the position of its neighbours.
const Garlands = memo(function Garlands() {
  const lights = Array.from({ length: 19 }, (_, i) => {
    const t = (i + 0.5) / 19
    return (
      <i
        key={i}
        style={sceneStyle({
          '--x': t * 100 + '%',
          '--y': 4 * t * (1 - t) * 100 + '%',
          '--phase': -((i * 131) % 32) / 3 + 's',
          '--lead': 0.08 + Math.abs(9 - i) * 0.055 + 's',
          '--tilt': (t - 0.5) * 7 + 'deg',
        })}
      >
        <b />
      </i>
    )
  })
  return (
    <div className="meadow-lights" aria-hidden>
      <svg viewBox="0 0 100 20" preserveAspectRatio="none">
        <path d="M0 0Q50 40 100 0" fill="none" vectorEffect="non-scaling-stroke" />
      </svg>
      {lights}
    </div>
  )
})

const Sparks = memo(function Sparks() {
  return (
    <div aria-hidden className="meadow-sparks">
      {Array.from({ length: 32 }, (_, n) => {
        const x = ((n * 314159) % 967) / 967
        const y = n < 23 ? 0.703 + (0.244 * ((n * 31) % 23)) / 23 : 0.13 + (0.56 * ((n * 11) % 9)) / 9
        return (
          <i
            key={n}
            style={sceneStyle({
              '--x': x * 100 + '%',
              '--y': y * 100 + '%',
              '--drift': (n % 2 ? 1 : -1) * (11 + ((n * 51) % 32)) + 'px',
              '--rise': -(16 + ((n * 37) % 47)) + 'px',
              '--period': 9 + ((n * 17) % 29) * 0.27 + 's',
              '--phase': -((n * 2917) % 1300) / 100 + 's',
              '--glint': 1.35 + ((n * 27) % 40) * 0.08 + 'px',
            })}
          />
        )
      })}
    </div>
  )
})
type Wish = { id: number; x: number; y: number; left: boolean; auto: boolean }

export default function Meadow({ print, active }: { print: string; active: boolean }) {
  const [trails, set] = useState<Wish[]>([])
  const serial = useRef(0)
  const send = useCallback((x: number, y: number, auto = false) => {
    const wish = { id: ++serial.current, x, y, left: x >= 0.5, auto }
    set((list) => [...list.slice(-3), wish])
  }, [])
  function point(e: MouseEvent<HTMLButtonElement>) {
    const bounds = e.currentTarget.getBoundingClientRect()
    const x = e.detail ? (e.clientX - bounds.left) / bounds.width : 0.72
    const slide = e.currentTarget
      .closest('.screen-stage')
      ?.querySelector('.projected-slide[data-visible="true"]')
      ?.getBoundingClientRect()
    // Keep wishes in the visible patch of sky, even above a panoramic print.
    const ceiling =
      slide && e.clientX > slide.left - 15 && e.clientX < slide.right + 15
        ? (slide.top - bounds.top - 30) / bounds.height
        : 0.29
    const y = e.detail ? Math.min((e.clientY - bounds.top) / bounds.height, ceiling) : 0.085
    send(Math.min(0.95, Math.max(0.05, x)), Math.max(0.046, y))
    cue('wish', x)
  }
  useEffect(() => {
    if (!active || !print || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setTimeout(() => {
      if (interrupted() || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const narrow = matchMedia('(max-aspect-ratio:2/3)').matches
      const edge = narrow ? 0.19 : 0.102
      send(serial.current % 2 ? edge : 1 - edge, narrow ? 0.155 : 0.114, true)
    }, 960)
    return () => clearTimeout(timer)
  }, [print, send, active])
  return (
    <div className="meadow-land" inert={!active}>
      <Backcloth />
      <Sparks />
      <div className="meadow-comets" aria-hidden>
        {trails.map(({ id, x, y, left, auto }) => (
          <i
            key={id}
            data-west={left || undefined}
            data-high={auto || undefined}
            style={sceneStyle({ '--x': x * 100 + '%', '--y': y * 100 + '%' })}
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) set((list) => list.filter((w) => w.id !== id))
            }}
          >
            <b />
          </i>
        ))}
      </div>
      <Garlands />
      <button
        aria-label="划一颗流星"
        aria-description="点一下夜空，划一颗流星"
        className="meadow-wish"
        onClick={point}
      />
    </div>
  )
}
