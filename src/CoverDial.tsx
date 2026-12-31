import { Proof } from './Proof'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ArrowLeft, ArrowRight, Pause, Play, ChevronUp } from 'lucide-react'
import type { Photo } from './types'

const pad = (n: number) => String(n).padStart(2, '0')
type DialProps = {
  photos: Photo[]
  index: number
  busy: boolean
  turning?: number
  playing: boolean
  play: (next: boolean) => void
  pick: (i: number) => void
  move: (step: number, automatic?: boolean) => void
  anticipate: (step: number) => void
}

export default function CoverDial({
  photos,
  index,
  busy,
  turning,
  playing,
  play,
  pick,
  move,
  anticipate,
}: DialProps) {
  const [expanded, unroll] = useState(false)
  const [waiting, wait] = useState<number>()
  // The old print and its caption stay on the wall until the next is
  // decoded. Signal a slow change without flashing on a warm one.
  useEffect(() => {
    if (turning === undefined) {
      wait(undefined)
      return
    }
    const timer = window.setTimeout(() => wait(turning), 400)
    return () => window.clearTimeout(timer)
  }, [turning])
  const dial = useRef<HTMLDivElement>(null)
  const sprockets = useRef<HTMLDivElement>(null)
  const open = useRef<HTMLButtonElement>(null)
  const progress = useRef<SVGCircleElement>(null)
  const hover = useRef(0)
  const clear = () => window.clearTimeout(hover.current)
  useLayoutEffect(() => clear, [busy, index])
  const approach = (step: number) => ({
    onPointerEnter(event: PointerEvent) {
      if (event.pointerType !== 'mouse' || busy) return
      clear()
      hover.current = window.setTimeout(() => anticipate(step), 100)
    },
    onPointerLeave: clear,
    onPointerDown(event: PointerEvent) {
      clear()
      if (event.isPrimary && !event.button) anticipate(step)
    },
    onFocus: () => anticipate(step),
  })
  const advance = useRef(move)
  useLayoutEffect(() => {
    advance.current = move
  })

  // A full exposure gets eight seconds, even on a slow connection. Do not
  // wind on behind the viewer, off screen or while the visitor is in a menu.
  useEffect(() => {
    const ring = progress.current!
    ring.style.strokeDashoffset = '1'
    if (!playing || busy || expanded) return
    const hero = dial.current!.closest('.hero')!
    const tools = dial.current!.closest<HTMLElement>('.cover-tools')!
    let elapsed = 0,
      frame = 0,
      last = 0
    function develop(now: number) {
      if (
        !document.hidden &&
        !tools.inert &&
        !history.state?.light &&
        !document.querySelector('dialog[open],.top.expanded')
      ) {
        elapsed += last ? Math.min(now - last, 125) : 0
        ring.style.strokeDashoffset = String(1 - elapsed / 8000)
        if (elapsed >= 8000) {
          advance.current(1, true)
          return
        }
      }
      last = now
      frame = requestAnimationFrame(develop)
    }
    const observation = new IntersectionObserver(
      ([entry]) => {
        cancelAnimationFrame(frame)
        last = 0
        if (entry.intersectionRatio >= 0.6) frame = requestAnimationFrame(develop)
      },
      { threshold: 0.6 },
    )
    observation.observe(hero)
    return () => {
      observation.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [index, playing, busy, expanded])

  function close() {
    unroll(false)
    open.current?.focus({ preventScroll: true })
  }
  function focusFrame(i: number, instant = false) {
    const strip = sprockets.current!
    const el = strip.children[i] as HTMLButtonElement
    if (!el) return
    el.focus({ preventScroll: true })
    const left = el.offsetLeft + (el.clientWidth - strip.clientWidth) / 2
    strip.scrollTo({
      left,
      behavior: instant || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }
  useLayoutEffect(() => {
    if (!expanded) return
    focusFrame(index, true)
    const outside = (e: Event) => {
      if (!dial.current?.contains(e.target as Node)) unroll(false)
    }
    const onScroll = () => {
      if (scrollY > innerHeight * 0.1) unroll(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
      window.removeEventListener('scroll', onScroll)
    }
  }, [index, expanded])
  return (
    <div className="switch" ref={dial} role="group" aria-label="封面放映">
      <button
        className="wind-frame"
        aria-label="上一张封面"
        {...approach(-1)}
        onClick={() => {
          unroll(false)
          move(-1)
        }}
      >
        <ArrowLeft />
      </button>
      <button
        className="wind-frame projector-key"
        aria-label={playing ? '暂停封面放映' : '播放封面'}
        aria-pressed={playing}
        title={playing ? '暂停放映' : '自动放映'}
        onClick={() => {
          unroll(false)
          play(!playing)
        }}
      >
        {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        <svg className="time-ring" aria-hidden viewBox="0 0 48 48" fill="none">
          <circle
            cx="24"
            cy="24"
            r="23"
            pathLength="1"
            strokeDasharray="1"
            strokeDashoffset="1"
            ref={progress}
          />
        </svg>
      </button>
      <button
        className="wind-frame"
        aria-label="下一张封面"
        {...approach(1)}
        onClick={() => {
          unroll(false)
          move(1)
        }}
      >
        <ArrowRight />
      </button>
      <button
        className="take-up"
        ref={open}
        onClick={() => {
          play(false)
          unroll((v) => !v)
        }}
        aria-expanded={expanded}
        aria-controls={expanded ? 'cover-strip' : undefined}
        aria-label={(expanded ? '收起' : '展开') + '封面底片，' + pad(index + 1) + ' / ' + pad(photos.length)}
        title={expanded ? '收起底片' : '选看封面'}
      >
        <span key={index}>{pad(index + 1)}</span>{' '}
        <i className="meter">
          <i style={{ width: ((index + 1) / photos.length) * 100 + '%' }} />
        </i>
        <span>{pad(photos.length)}</span>
        <ChevronUp />
      </button>
      <span className="winding-note" role="status" aria-atomic>
        {!expanded && turning !== undefined && waiting === turning && (
          <span>
            <svg aria-hidden viewBox="0 0 22 22" fill="currentColor">
              <path d="M11 0Q12 10 22 11Q12 12 11 22Q10 12 0 11Q10 10 11 0Z" />
            </svg>
            <b>{pad(turning + 1)}</b> 正在显影
          </span>
        )}
      </span>
      {expanded && (
        <div
          className="negative-strip"
          ref={sprockets}
          role="group"
          aria-label="封面底片"
          id="cover-strip"
          style={
            {
              '--length': 'calc(40px + ' + photos.length + ' * (var(--strip-size) + var(--strip-gap)))',
            } as CSSProperties
          }
          onKeyDown={(e) => {
            const at = Array.prototype.indexOf.call(sprockets.current!.children, e.target)
            const next =
              e.key === 'ArrowLeft'
                ? at - 1
                : e.key === 'ArrowRight'
                  ? at + 1
                  : e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? photos.length - 1
                      : undefined
            if (next === undefined) return
            e.preventDefault()
            e.stopPropagation()
            focusFrame((next + photos.length) % photos.length)
          }}
        >
          {photos.map((p, i) => (
            <button
              key={p.id}
              aria-label={'第' + (i + 1) + '张，' + p.title}
              aria-current={i === index || undefined}
              onClick={() => {
                close()
                pick(i)
              }}
              title={p.title}
            >
              <Proof photo={p} loading="lazy" src={p.thumb} alt="" draggable={false} />
              <b>{pad(i + 1)}</b>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
