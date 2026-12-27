import { memo, useEffect, useRef, useState, useLayoutEffect, useMemo } from 'react'
import type { Photo } from './types'
import { ratioOf } from './contactLayout'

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
  const step = held ?? index
  const label = list[step].date.replaceAll('-', ' . ')
  useEffect(() => {
    if (held === null) {
      expose(-1)
      return
    }
    const timer = window.setTimeout(() => expose(held), 155)
    return () => clearTimeout(timer)
  }, [held])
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
        onPointerDown={(e) => {
          wake()
          pause()
          e.currentTarget.setPointerCapture(e.pointerId)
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
          {preview === step && <img src={list[step].thumb} alt="" />}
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
  const [width, resize] = useState(0)
  const [scroll, shift] = useState(0)
  const stops = useMemo(() => {
    const result = [0]
    list.forEach((p, i) =>
      result.push(result[i] + Math.min(96, Math.max(44, Math.round(38 * ratioOf(p)))) + 8),
    )
    return result
  }, [list])
  const length = stops[list.length]
  const edge = Math.max((width - length) / 2, Math.min(0.118 * width, 95))
  const start = frameAt(stops, scroll - edge - 155)
  const end = frameAt(stops, scroll + width - edge + 155) + 1
  useLayoutEffect(() => {
    const el = element.current!
    const measure = () => resize(el.clientWidth)
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const el = element.current!
    if (el.contains(document.activeElement)) el.closest('dialog')?.focus({ preventScroll: true })
    const left = edge + (stops[index] + stops[index + 1] - width) / 2
    const smooth =
      Math.abs(el.scrollLeft - left) < el.clientWidth &&
      !matchMedia('(prefers-reduced-motion:reduce)').matches
    el.scrollTo({ left, behavior: smooth ? 'smooth' : 'instant' })
    if (!smooth) shift(el.scrollLeft)
  }, [index, stops, width, edge])
  return (
    <div className="pv-reel">
      {list.length > 24 && <Seek list={list} index={index} select={select} pause={pause} wake={wake} />}
      <div
        ref={element}
        className="pv-film"
        role="group"
        aria-label="照片缩略图"
        onPointerDown={() => {
          wake()
          pause()
        }}
        onScroll={(e) => {
          if (!playing) wake()
          shift(e.currentTarget.scrollLeft)
        }}
        onWheel={(e) => {
          pause()
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
        }}
      >
        <div style={{ width: length + 2 * edge }}>
          {width > 0 &&
            list.slice(start, end).map((photo, k) => {
              const n = start + k
              return (
                <button
                  key={photo.id}
                  type="button"
                  style={{ left: edge + stops[n] + 4, width: stops[n + 1] - stops[n] - 8 }}
                  aria-label={'第 ' + (n + 1) + ' 张，' + photo.title}
                  title={photo.title}
                  aria-current={n === index ? 'true' : undefined}
                  tabIndex={n === index ? 0 : -1}
                  onClick={() => select(n)}
                >
                  <img src={photo.thumb} alt="" draggable={false} />
                </button>
              )
            })}
        </div>
      </div>
    </div>
  )
})
