import { Proof } from './Proof'
import { memo, useEffect, useRef, useState, useLayoutEffect, useMemo } from 'react'
import type { Photo } from './types'
import { ratioOf } from './contactLayout'
import { Star } from './Star'
import { useSelection } from './selection'

type Props = {
  list: Photo[]
  index: number
  select: (i: number) => void
  wake: () => void
  pause: () => void
  playing: boolean
}

function frameAt(stops: number[], x: number) {
  let lo = 0,
    hi = stops.length - 1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >>> 1
    if (stops[mid] <= x) lo = mid
    else hi = mid
  }
  return lo
}

// A fingertip can travel over years on this narrow scale. Show the date
// immediately but request a preview only at rest. Commit once on release.
function Seek({ list, index, select, wake, pause }: Omit<Props, 'playing'>) {
  const [held, hold] = useState<number | null>(null)
  const [preview, expose] = useState(-1)
  // The last pick can disappear while another finger holds the slider.
  const step = Math.min(held ?? index, list.length - 1)
  const label = list[step].date.replaceAll('-', ' . ')
  useEffect(() => {
    if (held === null) {
      expose(-1)
      return
    }
    const timer = window.setTimeout(() => expose(step), 155)
    return () => clearTimeout(timer)
  }, [held, step])
  return (
    <div className="pv-seek">
      <input
        type="range"
        min="1"
        max={list.length}
        value={step + 1}
        aria-label="定位照片"
        aria-valuetext={'第 ' + (step + 1) + ' 张，' + list[step].date}
        style={{ backgroundSize: (100 * step) / (list.length - 1) + '% 1px' }}
        onPointerDown={() => {
          wake()
          pause()
          hold(index)
        }}
        onPointerMove={(e) => {
          if (e.buttons) wake()
        }}
        onChange={(e) => {
          const n = +e.target.value - 1
          wake()
          if (held === null) select(n)
          else hold(n)
        }}
        onPointerUp={(e) => {
          if (held !== null) select(+e.currentTarget.value - 1)
          hold(null)
          wake()
        }}
        onPointerCancel={() => hold(null)}
        onLostPointerCapture={() => hold(null)}
        onBlur={() => hold(null)}
      />
      {held !== null && (
        <output style={{ left: 'clamp(78px,' + (100 * step) / (list.length - 1) + '%,100% - 78px)' }}>
          {preview === step && <Proof photo={list[step]} src={list[step].thumb} alt="" />}
          <strong>
            {step + 1} / {list.length}
          </strong>
          <small>{label}</small>
        </output>
      )}
    </div>
  )
}

// The strip has a fixed optical height and variable print widths. Binary
// search the cumulative widths so only a small window is mounted.
export const Film = memo(function Film({ list, index, select, wake, pause, playing }: Props) {
  const element = useRef<HTMLDivElement>(null)
  const hand = useRef<{ id: number; left: number; x: number } | undefined>(undefined)
  const moved = useRef(false)
  const picked = useSelection()
  const marked = useMemo(() => new Set(picked), [picked])
  const [width, resize] = useState(0)
  const positioned = useRef(false)
  const [{ start, end }, show] = useState({ start: 0, end: 0 })
  const stops = useMemo(() => {
    const result = [0]
    list.forEach((p, i) =>
      result.push(result[i] + Math.min(96, Math.max(44, Math.round(38 * ratioOf(p)))) + 8),
    )
    return result
  }, [list])
  const length = stops[list.length]
  const edge = Math.max((width - length) / 2, Math.min(0.118 * width, 95))
  // The perforated emulsion follows the pictures on a short roll. On a
  // longer one both ends continue softly beyond the edge of the light table.
  const bleed = length + 2 * edge > width ? 0 : Math.max(0, edge - 28)
  function shift(left: number) {
    const start = frameAt(stops, left - edge - 155)
    const end = frameAt(stops, left + width - edge + 155) + 1
    show((v) => (v.start === start && v.end === end ? v : { start, end }))
  }
  useLayoutEffect(() => {
    const el = element.current!
    const measure = () => resize(el.clientWidth)
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (!width) return
    const el = element.current!
    if (el.contains(document.activeElement)) el.closest('dialog')?.focus({ preventScroll: true })
    const left = edge + (stops[index] + stops[index + 1] - width) / 2
    const smooth =
      positioned.current &&
      Math.abs(el.scrollLeft - left) < el.clientWidth &&
      !matchMedia('(prefers-reduced-motion:reduce)').matches
    el.scrollTo({ left, behavior: smooth ? 'smooth' : 'instant' })
    positioned.current = true
    // Position the empty roll before mounting any thumbnails. An opening
    // near the end must not fetch the head of the roll first.
    shift(el.scrollLeft)
  }, [index, stops, width, edge])
  function release(id: number) {
    if (hand.current?.id !== id) return
    hand.current = undefined
    element.current?.removeAttribute('data-panning')
    wake()
  }
  return (
    <div className="pv-reel">
      {list.length > 24 && <Seek list={list} index={index} select={select} pause={pause} wake={wake} />}
      <div
        ref={element}
        className="pv-film"
        role="group"
        aria-label="照片缩略图"
        data-travel={length + 2 * edge > width || undefined}
        onPointerDown={(e) => {
          wake()
          pause()
          moved.current = false
          if (e.pointerType !== 'mouse' || e.button !== 0 || e.currentTarget.scrollWidth <= width) return
          hand.current = { id: e.pointerId, left: e.currentTarget.scrollLeft, x: e.clientX }
        }}
        onPointerMove={(e) => {
          const start = hand.current
          if (!start || e.pointerId !== start.id) return
          if (!e.buttons) return release(e.pointerId)
          const distance = start.x - e.clientX
          if (!moved.current) {
            if (Math.abs(distance) < 5) return
            e.currentTarget.setPointerCapture(e.pointerId)
            e.currentTarget.setAttribute('data-panning', '')
            moved.current = true
          }
          e.currentTarget.scrollLeft = start.left + distance
        }}
        onPointerUp={(e) => release(e.pointerId)}
        onPointerCancel={(e) => release(e.pointerId)}
        onLostPointerCapture={(e) => release(e.pointerId)}
        onClickCapture={(e) => {
          if (moved.current && e.detail) {
            e.preventDefault()
            e.stopPropagation()
          }
        }}
        onScroll={(e) => {
          if (!playing) wake()
          shift(e.currentTarget.scrollLeft)
        }}
        onWheel={(e) => {
          pause()
          wake()
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
        }}
      >
        <div style={{ width: length + 2 * edge }}>
          <span className="pv-emulsion" aria-hidden style={{ left: bleed, right: bleed }} />
          {width > 0 &&
            list.slice(start, end).map((photo, k) => {
              const n = start + k
              return (
                <button
                  key={photo.id}
                  type="button"
                  style={{ left: edge + stops[n] + 4, width: stops[n + 1] - stops[n] - 8 }}
                  aria-label={
                    '第 ' + (n + 1) + ' 张，' + photo.title + (marked.has(photo.id) ? '，已加入放映室' : '')
                  }
                  title={photo.title}
                  aria-current={n === index ? 'true' : undefined}
                  tabIndex={n === index ? 0 : -1}
                  onClick={() => select(n)}
                >
                  <Proof
                    photo={photo}
                    src={photo.thumb}
                    alt=""
                    draggable={false}
                    decoding="async"
                    fetchPriority="low"
                  />
                  {marked.has(photo.id) && (
                    <span className="pv-chosen" aria-hidden>
                      <Star lit />
                    </span>
                  )}
                </button>
              )
            })}
        </div>
      </div>
    </div>
  )
})
