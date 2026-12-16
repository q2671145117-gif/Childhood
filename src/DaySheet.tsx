import { memo, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Scan } from 'lucide-react'
import type { GalleryProps, Photo } from './types'
import { dayLayout, dayWindow, atHeight } from './contactLayout'
import { preview } from './archiveTools'

type Props = GalleryProps & { dense: boolean }
const serial = (i: number) => String(i + 1).padStart(2, '0')
const Tile = memo(function Tile({
  p,
  index,
  width,
  tab,
  open,
  photos,
}: {
  p: Photo
  index: number
  width: number
  tab: boolean
  open: GalleryProps['open']
  photos: Photo[]
}) {
  const autoTitle = p.title.startsWith(p.date) && /^\d{4}-\d{2}-\d{2}(?:\s*[·•]\s*\d+)?$/.test(p.title)
  return (
    <button
      style={{ width }}
      data-number={index}
      tabIndex={tab ? 0 : -1}
      onClick={() => open(photos, index)}
      aria-label={'查看原幅，第' + (index + 1) + '张，' + p.title}
    >
      <img
        data-print-source={p.id}
        {...preview(p, Math.ceil(width) + 'px')}
        loading="lazy"
        decoding="async"
        alt={p.title}
        onLoad={({ currentTarget }) => currentTarget.setAttribute('data-on', '')}
      />
      <span className="day-legend" aria-hidden>
        <i>{serial(index)}</i>
        {!autoTitle && <span>{p.title}</span>}
        <Scan />
      </span>
    </button>
  )
})

// Keep day lists in the browser's normal document scroll. The full length
// exists before any photo loads, but only a few nearby rows need DOM nodes.
export default function DaySheet({ photos, open, dense }: Props) {
  const sheet = useRef<HTMLDivElement>(null)
  const [size, measure] = useState(() => ({ width: Math.round(innerWidth * 0.9), height: innerHeight }))
  const layout = useMemo(() => dayLayout(photos, size.width, size.height, dense), [photos, size, dense])
  const { rows, gap, height } = layout
  const anchor = useRef<{ index: number; fraction: number } | undefined>(undefined)
  const firstY = useRef(history.state?.y || 0)
  const pending = useRef<number | undefined>(undefined)
  const [focus, setFocus] = useState(0)
  const [visible, update] = useState(() => dayWindow(rows, 0, size.height))
  useLayoutEffect(() => {
    const el = sheet.current!
    const resize = () => {
      const width = el.getBoundingClientRect().width,
        height = innerHeight
      if (!width || !height) return
      measure((s) => (s.width === width && s.height === height ? s : { width, height }))
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    window.addEventListener('resize', resize)
    resize()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [])
  useLayoutEffect(() => {
    const el = sheet.current!
    // The browser can clamp scrollY as soon as the document becomes shorter.
    // Use the last position measured on the previous sheet, before that clamp.
    const marked = anchor.current
    const measured = Math.abs(el.getBoundingClientRect().width - size.width) < 0.01
    if (measured && marked) {
      const row = rows.find((r) => r.end > marked.index)
      if (row)
        window.scrollBy(
          0,
          el.getBoundingClientRect().top + row.y + row.height * marked.fraction - innerHeight * 0.5,
        )
    } else if (measured && firstY.current > 0) {
      window.scrollTo(0, firstY.current)
    }
    if (measured) firstY.current = 0
    const scroll = () => {
      const offset = -el.getBoundingClientRect().top
      if (measured) {
        const center = offset + size.height * 0.5
        const row = rows[atHeight(rows, center)]
        anchor.current =
          row && offset > 0
            ? { index: row.start, fraction: Math.max(0.02, Math.min(0.98, (center - row.y) / row.height)) }
            : undefined
      }
      const next = dayWindow(rows, offset, innerHeight)
      update((v) => (next.start === v.start && next.end === v.end ? v : next))
    }
    scroll()
    window.addEventListener('scroll', scroll, { passive: true })
    return () => window.removeEventListener('scroll', scroll)
  }, [layout, rows, size])
  useLayoutEffect(() => {
    if (pending.current === undefined) return
    const el = sheet.current?.querySelector<HTMLButtonElement>('[data-number="' + pending.current + '"]')
    if (!el) return
    pending.current = undefined
    el.focus({ preventScroll: true })
  })
  const first = rows[visible.start]?.start ?? 0
  const last = rows[visible.end - 1]?.end ?? photos.length
  const selected = focus >= first && focus < last ? focus : first
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return
    const item = Number((e.target as HTMLElement).closest('button')?.dataset.number)
    if (!Number.isInteger(item)) return
    const line = rows.findIndex((r) => r.start <= item && item < r.end)
    let next = item
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') next += e.key === 'ArrowRight' ? 1 : -1
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = photos.length - 1
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const row = rows[line + (e.key === 'ArrowDown' ? 1 : -1)]
      if (row) next = Math.min(row.end - 1, row.start + item - rows[line].start)
    } else return
    e.preventDefault()
    if (next === item || next < 0 || next >= photos.length) return
    const to = rows.find((r) => r.end > next)!
    const top = sheet.current!.getBoundingClientRect().top + to.y
    if (top < 135 || top + to.height > innerHeight - 16)
      window.scrollBy(0, top + (to.height - innerHeight) * 0.5 - 51)
    pending.current = next
    setFocus(next)
    update(dayWindow(rows, -sheet.current!.getBoundingClientRect().top, innerHeight))
  }
  return (
    <div
      ref={sheet}
      className="ar-contact"
      data-dense={dense}
      style={{ height }}
      onKeyDown={keys}
      role="group"
      aria-label="当日照片，方向键浏览"
    >
      {rows.slice(visible.start, visible.end).map((row) => (
        <div className="day-row" key={row.start} style={{ height: row.height, top: row.y, gap }}>
          {row.widths.map((width, col) => {
            const i = row.start + col,
              p = photos[i]
            return (
              <Tile
                key={p.id}
                width={width}
                p={p}
                index={i}
                tab={selected === i}
                open={open}
                photos={photos}
              />
            )
          })}
        </div>
      ))}
    </div>
  )
}
