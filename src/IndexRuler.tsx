import { memo, useId, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import type { Photo } from './types'
import { sceneStyle } from './scene'
import './indexRuler.css'

// A little stamp from the train window, entirely drawn in the margin.
// Previewing a date never asks the server for an unseen photograph.
const Landscape = memo(function Landscape() {
  const sky = useId()
  return (
    <svg className="ruler-land" viewBox="0 0 104 84" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={sky} x2="0" y2="1">
          <stop stopColor="var(--sky)" />
          <stop offset=".63" stopColor="var(--dusk)" />
          <stop offset="1" stopColor="var(--lake)" />
        </linearGradient>
      </defs>
      <path fill={'url(#' + sky + ')'} d="M0 0h104v84H0z" />
      <path
        fill="#fff9e0"
        opacity=".64"
        d="M0 25c11 2 15-7 25-6 4 0 7 2 14 1 5-.8 18-1 24 1-20 3-28 1-40 5L0 29Z"
      />
      <circle cx="76" cy="28" r="12" fill="#fff9dd" opacity=".28" />
      <circle cx="76" cy="28" r="9" fill="#fff8e1" />
      <path
        stroke="#334c52"
        strokeWidth="1.2"
        strokeLinecap="round"
        d="M36 22q4-.5 6 3 1-4 6-5m-21 8q2-1 5 1 1-3 4-4"
      />
      <path fill="var(--far)" d="m0 40 16 5 29-9 19 8 18-4 22-10v24H0Z" />
      <path fill="var(--hill)" d="m0 40 14-7 24 10 11-1 21 10H0Zm104-1-16 5-10 6 26-1z" />
      <path fill="var(--lake)" d="M0 52h104v33H0z" />
      <path stroke="#fffae0" opacity=".76" d="M68 54h14m-9 2h11m-18 3h13m-5 3h15m-23 2h13m-38-4h12m-15 3h7" />
      <path fill="var(--meadow)" d="M0 53q34 5 76 22l28-5v16H0Z" />
      <path fill="var(--forest)" d="M0 72q14 5 54 5l50-18v27H0Z" />
      <path
        fill="var(--foliage)"
        d="M7 39c-1-8 4-13 10-10-3-10 14-8 14 3 7-1 12 13-2 13-4 8-12 6-12 3-7 3-14 1-15-3-1-3 2-6 5-6Z"
      />
      <path stroke="#3a4b41" strokeWidth="1.6" d="m21 61-1-26m1 12-9-7m8 11 10-13" />
      <path
        stroke="#ffefb7"
        strokeLinecap="round"
        strokeWidth="1.8"
        d="m8 64 3-1m20 3h1m11 7h3m48-3 3-1m-18 8 2-1"
      />
      <path fill="#fffcee" d="M44 55v-5l8-4 4 6v6z" />
      <path fill="#be553b" d="m41 51 11-7 5 8-5-4Z" />
      <path stroke="#5e6566" strokeWidth="1.7" d="m49 56v-4" />
    </svg>
  )
})

interface Drag {
  pointer: number
  top: number
  span: number
  hold: number
  x: number
  fine?: { y: number; value: number }
  value: number
}

interface Props {
  photos: Photo[]
  position: number
  height: number
  jump: (index: number, focus?: boolean) => void
}

const limit = (n: number, last: number) => Math.max(0, Math.min(last, n))

// No scrolling or grid work until the reader releases the bookmark.
// A reader can also follow the ruler one picture at a time with the arrow keys.
export default function IndexRuler({ photos, position, height, jump }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const drag = useRef<Drag | null>(null)
  const [sample, preview] = useState<number>()
  const [fine, tune] = useState(false)
  const precise = photos.length > height - 38
  const last = photos.length - 1
  const cursor = Math.min(sample ?? position, last)
  const date = photos[cursor].date
  const quarter = Math.floor((Number(date.slice(5, 7)) % 12) / 3)
  const label = '第 ' + (cursor + 1) + ' 张，共 ' + photos.length + ' 张，' + date
  function cancel() {
    drag.current = null
    preview(undefined)
    tune(false)
  }
  useLayoutEffect(() => {
    cancel()
    window.addEventListener('blur', cancel)
    return () => window.removeEventListener('blur', cancel)
  }, [height, photos])
  function track(e: PointerEvent) {
    const active = drag.current
    if (active?.pointer !== e.pointerId) return
    const y = e.clientY - active.top
    // On very long rolls, move a finger left without lifting to shift
    // into single-frame steps. The first fine step starts at the exact
    // number already visible under the finger.
    if (precise && active.x - e.clientX > (active.fine ? 32 : 59)) {
      if (!active.fine) {
        active.fine = { y, value: active.value }
        tune(true)
      }
      active.value = limit(active.fine.value + Math.round((y - active.fine.y) / 5), last)
    } else {
      if (active.fine) {
        active.fine = undefined
        tune(false)
      }
      const t = y <= 0 ? 0 : y >= active.span ? 1 : (y - active.hold) / active.span
      active.value = limit(Math.round(t * last), last)
    }
    preview(active.value)
  }
  return (
    <div
      className="index-ruler"
      data-holding={sample !== undefined || undefined}
      data-season={quarter}
      style={sceneStyle({ '--space': height + 'px', '--at': cursor / last })}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || drag.current) return
        e.preventDefault()
        input.current?.focus({ preventScroll: true })
        const el = e.currentTarget
        const { top, height } = el.querySelector('.ruler-ticks')!.getBoundingClientRect()
        const offset = e.clientY - top - (height * position) / last
        drag.current = {
          pointer: e.pointerId,
          top,
          x: e.clientX,
          span: height,
          hold: Math.abs(offset) < 16 ? offset : 0,
          value: position,
        }
        el.setPointerCapture(e.pointerId)
        track(e)
      }}
      onPointerMove={track}
      onPointerUp={(e) => {
        if (drag.current?.pointer !== e.pointerId) return
        track(e)
        const target = drag.current.value
        cancel()
        input.current?.blur()
        jump(target, false)
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
    >
      <input
        ref={input}
        type="range"
        aria-label="按序号定位照片"
        aria-orientation="vertical"
        aria-valuetext={label}
        min="0"
        max={last}
        value={cursor}
        onBlur={cancel}
        onChange={(e) => {
          if (!drag.current) jump(e.currentTarget.valueAsNumber, false)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            cancel()
            input.current?.blur()
            return
          }
          if (e.ctrlKey || e.altKey || e.metaKey || drag.current) return
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            jump(cursor)
            return
          }
          const page = Math.max(1, Math.ceil(last / 20))
          const destinations: Record<string, number> = {
            ArrowDown: cursor + 1,
            ArrowRight: cursor + 1,
            ArrowUp: cursor - 1,
            ArrowLeft: cursor - 1,
            Home: 0,
            End: last,
            PageDown: cursor + page,
            PageUp: cursor - page,
          }
          if (Object.hasOwn(destinations, e.key)) {
            e.preventDefault()
            e.stopPropagation()
            jump(limit(destinations[e.key], last), false)
          }
        }}
      />
      <div className="ruler-ticks" aria-hidden="true">
        <i />
        <span className="ruler-mark" />
        <div className="ruler-post">
          <div className="ruler-stamp">
            <Landscape />
          </div>
          <div>
            <span>
              <b>{cursor + 1}</b> / {photos.length}
            </span>
            <time dateTime={date}>{date.replaceAll('-', ' . ')}</time>
            {precise && sample !== undefined && <small>{fine ? '逐张精调' : '向左滑可精调'}</small>}
          </div>
        </div>
      </div>
    </div>
  )
}
