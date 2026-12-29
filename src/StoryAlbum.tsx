import { Proof } from './Proof'
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Sunlight } from './Sunlight'
import { SummerSeeds } from './SummerSeeds'
import { memoryRoll } from './homeSequence'
import { cue } from './cue'
import type { GalleryProps, Photo } from './types'
import './storyAlbum.css'

function Flight({ trip }: { trip: number }) {
  const replay = useRef<(() => void) | null>(null)
  const flight = useRef<SVGSVGElement>(null)
  const trail = 'M0 101 C127 165 295 103 271 45 C246 -12 171 53 239 91 S437 148 603 17'
  useLayoutEffect(() => {
    const svg = flight.current!
    const path = svg.querySelector<SVGPathElement>('mask path')!
    const plane = svg.querySelector('g')!
    const length = path.getTotalLength()
    const move = (progress: number) => {
      const distance = progress * length
      const { x, y } = path.getPointAtLength(distance)
      const ahead = path.getPointAtLength(distance + 1)
      const angle = (Math.atan2(ahead.y - y, ahead.x - x) * 180) / Math.PI
      // Bank the folded wings during the tight loop.
      const bank = 1 - 0.36 * Math.sin(Math.PI * Math.max(0, Math.min(1, (progress - 0.24) / 0.45))) ** 2
      plane.setAttribute(
        'transform',
        'translate(' + x + ' ' + y + ') rotate(' + angle + ') scale(1 ' + bank + ')',
      )
      path.setAttribute('stroke-dashoffset', String(1 - progress))
    }
    // Fly from the first gesture, even while the scroll engine is downloading.
    // Only the time spent tracing the path needs animation frames.
    const reduced = matchMedia('(prefers-reduced-motion:reduce)')
    let time = 0,
      target = 0,
      frame = 0,
      previous = 0
    const paint = () => move(0.01 + 0.985 * (1 - Math.cos(time * Math.PI)) * 0.5)
    const tick = (now: number) => {
      const step = Math.max(0, now - previous) / 1320
      time = target ? Math.min(1, time + step) : Math.max(0, time - step)
      previous = now
      paint()
      frame = time === target ? 0 : requestAnimationFrame(tick)
    }
    const fly = (to: number, restart = false) => {
      target = to
      if (reduced.matches || restart) {
        cancelAnimationFrame(frame)
        frame = 0
        time = reduced.matches ? 1 : 0
        paint()
      }
      if (!frame && !reduced.matches && time !== target) {
        previous = performance.now()
        frame = requestAnimationFrame(tick)
      }
    }
    const preference = () => fly(target)
    replay.current = () => fly(1, true)
    if (reduced.matches) time = 1
    paint()
    // Crossing the lower edge in reverse takes the plane back to its start.
    let cancelled = false
    const observer = new IntersectionObserver(
      (entries) => {
        if (cancelled) return
        const entry = entries[entries.length - 1]
        const rect = entry.boundingClientRect
        fly(rect.top + rect.height / 2 <= (entry.rootBounds?.bottom ?? innerHeight) ? 1 : 0)
      },
      { threshold: [0, 0.5, 1] },
    )
    observer.observe(svg)
    reduced.addEventListener('change', preference)
    return () => {
      cancelled = true
      replay.current = null
      observer.disconnect()
      cancelAnimationFrame(frame)
      reduced.removeEventListener('change', preference)
    }
  }, [])
  useLayoutEffect(() => {
    if (trip) replay.current?.()
  }, [trip])
  return (
    <svg className="flight" viewBox="-34 -24 690 178" ref={flight} aria-hidden="true" fill="none">
      <defs>
        <mask id="flight-ink">
          <path pathLength="1" strokeDasharray="1" d={trail} stroke="white" strokeWidth="6" />
        </mask>
      </defs>
      <path
        mask="url(#flight-ink)"
        d={trail}
        stroke="#49758a"
        strokeWidth="2.1"
        strokeDasharray="4 10"
        strokeLinecap="round"
      />
      <g>
        <g
          className="folded-plane"
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeWidth="1.9"
          stroke="#365f74"
        >
          <path d="M-34-29 46 0-33 25-19 5-25-1-19-7Z" fill="#fffef7" />
          <path d="M-34-29 46 0-19-7Z" fill="#ffe1a0" />
          <path d="M-19 5-25-1 46 0Z" fill="#eca64b" />
          <path d="M-33 25-19 5 46 0Z" fill="#fffef4" />
          <path d="M-25-1-19-7 46 0Z" fill="#fff7db" />
          <path d="M-16 7-27 21 28 4Z" stroke="none" fill="#e4eef2" />
          <path d="M-29-25-17-10 15-5Z" stroke="none" fill="#ffeabd" />
        </g>
      </g>
    </svg>
  )
}

type StoryProps = GalleryProps & {
  intro: string
  picks: Photo[]
  covers: Photo[]
  mounted: boolean
}

type Stack = {
  shown: number
  previous?: number
  requested?: number
  retry?: number
  skip?: number
  trip: number
}

export function StoryAlbum({ photos, open, intro, picks, covers, mounted }: StoryProps) {
  const paper = useRef<HTMLElement>(null)
  const roll = useMemo(() => memoryRoll(photos, picks, covers), [photos, picks, covers])
  const [stack, change] = useState<Stack>(() => ({
    shown: Number.isSafeInteger(history.state?.paper) && history.state.paper >= 0 ? history.state.paper : 0,
    trip: 0,
  }))
  const canTurn = roll.length >= 8
  const { shown, previous, requested, trip, retry, skip } = stack
  const busy = requested !== undefined
  const action = busy
    ? '正在显影'
    : retry !== undefined
      ? '再试一次'
      : skip !== undefined
        ? '跳过这组'
        : '换一组'
  const lines = intro.split(/\r?\n/)
  const short = lines.length <= 2 && lines.every((line) => line.length < 12)
  function spread(start: number, i: number) {
    return roll[(start + i) % roll.length]
  }

  // Develop only the four sheets the visitor actually asks for. Keep the
  // previous prints and all their click targets intact until all four decode.
  useLayoutEffect(() => {
    if (!busy) return
    if (!canTurn || requested % roll.length === shown % roll.length) {
      change({ shown, trip })
      return
    }
    const images = paper.current!.querySelectorAll<HTMLImageElement>('[data-waiting] img')
    let current = true
    const fail = () => {
      if (!current) return
      // Let a flaky connection recover once, then offer a way past a
      // permanently damaged sheet without fetching anything unasked.
      const next = (requested + 4) % roll.length
      if (retry === requested && roll.length >= 12 && next !== shown % roll.length)
        change({ shown, trip, skip: next })
      else change({ shown, trip, retry: requested })
      current = false
    }
    const timeout = window.setTimeout(fail, 12000)
    if (images.length !== 4) fail()
    else
      void Promise.all([...images].map((image) => image.decode())).then(() => {
        if (!current) return
        if (
          (location.hash || '#/') !== '#/' ||
          history.state?.light ||
          paper.current?.closest('[inert]') ||
          document.querySelector('dialog[open]')
        ) {
          change({ shown, trip })
          return
        }
        change({ shown: requested, previous: shown, trip })
      }, fail)
    return () => {
      current = false
      clearTimeout(timeout)
    }
  }, [busy, canTurn, requested, shown, trip, roll, retry])
  useLayoutEffect(() => {
    if (previous === undefined) return
    // Record the new page only once its four click targets have committed.
    // A return during decode must still lead to the prints the reader saw.
    if ((location.hash || '#/') === '#/' && !history.state?.light)
      history.replaceState({ ...history.state, paper: shown }, '')
    const delay = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 1250
    const id = window.setTimeout(() => change({ shown, trip }), delay)
    return () => clearTimeout(id)
  }, [shown, previous, trip])

  return (
    <section ref={paper} className="story">
      <Sunlight />
      {mounted && <SummerSeeds trip={trip} />}
      {picks.map((pick, i) => {
        const visible = canTurn ? spread(shown, i) : pick
        const leaf = (p: Photo, phase: 'here' | 'next' | 'last') => {
          const active = phase === 'here'
          return (
            <span
              className="memory-sheet"
              key={p.id}
              style={{ '--ratio': p.width / p.height } as CSSProperties}
              data-waiting={phase === 'next' || undefined}
              data-incoming={(active && previous !== undefined) || undefined}
              data-leaving={phase === 'last' || undefined}
              aria-hidden={!active || undefined}
            >
              <Proof
                photo={p}
                data-print-source={active ? p.id : undefined}
                src={mounted ? p.thumb : undefined}
                srcSet={
                  mounted && !covers.includes(p) && typeof p.metadata?.srcSet === 'string'
                    ? p.metadata.srcSet
                    : undefined
                }
                sizes="(max-width: 600px) 30vw, (max-width: 850px) 22vw, 18vw"
                loading={trip ? 'eager' : 'lazy'}
                fetchPriority={trip ? 'auto' : 'low'}
                onLoad={(e) => e.currentTarget.setAttribute('data-developed', '')}
                alt=""
                draggable={false}
              />
              <time dateTime={p.date}>{p.date.replaceAll('-', ' . ')}</time>
            </span>
          )
        }
        return (
          <button
            className={'memory m' + i}
            key={i}
            onClick={(event) => {
              if (busy) change({ shown, trip })
              // The sheets land at staggered times. Let a tap follow the
              // visible print even during the delay before its replacement.
              const arriving = event.currentTarget.querySelector('[data-incoming]')
              const chosen =
                arriving && previous !== undefined && Number(getComputedStyle(arriving).opacity) < 0.5
                  ? spread(previous, i)
                  : visible
              open(photos, photos.indexOf(chosen))
            }}
            aria-label={'查看原幅，' + visible.title}
          >
            {canTurn && previous !== undefined && leaf(spread(previous, i), 'last')}
            {leaf(visible, 'here')}
            {canTurn && busy && leaf(spread(requested, i), 'next')}
          </button>
        )
      })}
      <div className="story-note" data-poem={short || undefined}>
        <em>Childhood in Light</em>
        <p>
          {lines.map((line, i) => (
            <span key={i} style={{ '--line': Math.min(i, 3) } as CSSProperties}>
              {line || <br />}
            </span>
          ))}
        </p>
        {canTurn ? (
          <button
            className="send-plane"
            aria-label={'放飞纸飞机，' + (action === '换一组' ? '换一组照片' : action)}
            aria-busy={busy}
            aria-disabled={busy}
            onClick={() => {
              if (busy) return
              cue('wind')
              change({ shown, requested: retry ?? skip ?? (shown + 4) % roll.length, retry, trip: trip + 1 })
            }}
          >
            <Flight trip={trip} />
            <span className="flight-caption" role="status">
              {action}
            </span>
          </button>
        ) : (
          <div className="send-plane">
            <Flight trip={0} />
          </div>
        )}
      </div>
    </section>
  )
}
