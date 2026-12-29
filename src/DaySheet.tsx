import {
  memo,
  useEffect,
  useImperativeHandle,
  type Ref,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { Scan } from 'lucide-react'
import { TileProof } from './ProofLoss'
import type { GalleryProps, Photo } from './types'
import { dayLayout, dayWindow, atHeight, type Row } from './contactLayout'
import { preview } from './archiveTools'
import { canPrefetch } from './network'
import { sheetKey } from './sheetVisits'

export type SheetHandle = { jump: (index: number) => void }
type Props = GalleryProps & { dense: boolean; ref: Ref<SheetHandle>; onPosition: (index: number) => void }
const serial = (i: number) => String(i + 1).padStart(2, '0')

type Anchor = {
  id: string
  index: number
  fraction?: number // absent for an exact ruler or keyboard selection
  y: number
  width: number
  height: number
  dense: boolean
  count: number
}
type Visit = { key: string; date: string; category: string; anchor?: Anchor }

// Only a random handle goes in history. A new search, photographer filter
// or explicit preview must not overwrite the previous day's return point.
const visits = new Map<string, Visit>()
function visitDay(date: string): Visit {
  const { dayVisit, dayPick, dayCategory = '' } = history.state ?? {}
  const old = visits.get(dayVisit)
  if (dayPick === undefined && old?.date === date && old.category === dayCategory) return old
  return { key: sheetKey(), date, category: dayCategory }
}

function centerRow(sheet: HTMLElement, row: Row) {
  const top = sheet.getBoundingClientRect().top + row.y
  const center = (innerHeight + Math.min(150, innerHeight * 0.25)) / 2
  window.scrollBy({ top: top + row.height / 2 - center, behavior: 'instant' })
}

const Tile = memo(function Tile({
  p,
  index,
  width,
  tab,
  marked,
  open,
  photos,
}: {
  p: Photo
  index: number
  width: number
  tab: boolean
  marked: boolean
  open: GalleryProps['open']
  photos: Photo[]
}) {
  const autoTitle = p.title.startsWith(p.date) && /^\d{4}-\d{2}-\d{2}(?:\s*[·•]\s*\d+)?$/.test(p.title)
  return (
    <button
      style={{ width }}
      data-number={index}
      data-located={marked || undefined}
      tabIndex={tab ? 0 : -1}
      onClick={() => open(photos, index)}
      aria-label={'查看原幅，第' + (index + 1) + '张，' + p.title}
    >
      <TileProof
        photo={p}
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
export default memo(function DaySheet({ photos, open, dense, ref, onPosition }: Props) {
  const sheet = useRef<HTMLDivElement>(null)
  const [size, measure] = useState(() => ({ width: Math.round(innerWidth * 0.9), height: innerHeight }))
  const layout = useMemo(() => dayLayout(photos, size.width, size.height, dense), [photos, size, dense])
  const { rows, gap, height } = layout
  const [visit] = useState(() => visitDay(photos[0].date))
  const anchor = useRef(visit.anchor)
  const firstY = useRef<number | undefined>(history.state?.y || 0)
  const pending = useRef<number | undefined>(undefined)
  const reflowFocus = useRef<number | undefined>(undefined)
  const [focus, setFocus] = useState(0)
  const [mark, highlight] = useState<number | null>(null)
  function remember(index: number, fraction?: number) {
    anchor.current = {
      index,
      id: photos[index].id,
      fraction,
      y: scrollY,
      ...size,
      dense,
      count: photos.length,
    }
  }
  useLayoutEffect(() => {
    return () => {
      visits.delete(visit.key)
      if (anchor.current) visits.set(visit.key, { ...visit, anchor: anchor.current })
      if (visits.size > 24) visits.delete(visits.keys().next().value!)
    }
  }, [visit])
  useEffect(() => {
    if (mark === null) return
    const timer = window.setTimeout(() => highlight(null), 1600)
    return () => clearTimeout(timer)
  }, [mark])
  // Reserve the entire sheet immediately. Expose sources only after its
  // width, offset below the heading and restored scroll are known. Keep
  // the range with its rows so a reflow cannot briefly show a different set.
  const [visible, update] = useState({ rows, photos, start: 0, end: 0 })
  function reveal(offset: number, delta = 0) {
    const viewport = innerHeight
    const limited = !canPrefetch()
    update((v) => {
      const previous = v.rows === rows && v.end > v.start ? v : undefined
      const next = dayWindow(rows, offset, viewport, limited ? { delta, previous } : undefined)
      return v.rows === rows && next.start === v.start && next.end === v.end ? v : { rows, photos, ...next }
    })
  }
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
    const measured = (rect: DOMRect) =>
      Math.abs(rect.width - size.width) < 0.01 && innerHeight === size.height
    if (!measured(el.getBoundingClientRect())) return
    // Consume an explicit "看这一天" just once, before exposing *any*
    // thumbnails. The normal Back/Forward position takes over after that.
    const here = !history.state?.light && location.hash === '#/dates/' + visit.date
    const initial = here ? history.state?.dayPick : undefined
    if (Number.isInteger(initial) && photos[initial]) {
      pending.current = initial
      setFocus(initial)
      highlight(initial)
      centerRow(
        el,
        rows.find((r) => r.end > initial)!,
      )
      remember(initial)
    } else if (marked) {
      // Follow a moved print by ID within the current public roll only.
      // A withdrawn print yields its slot to the next surviving neighbour.
      const same = photos[marked.index]?.id === marked.id
      const at = same ? marked.index : photos.findIndex((p) => p.id === marked.id)
      const index = at < 0 ? Math.min(marked.index, photos.length - 1) : at
      const row = rows.find((r) => r.end > index)!
      if (
        same &&
        marked.count === photos.length &&
        marked.dense === dense &&
        marked.width === size.width &&
        marked.height === size.height
      )
        window.scrollTo(0, marked.y)
      else if (marked.fraction === undefined) {
        centerRow(el, row)
        if (firstY.current !== undefined && at >= 0) highlight(index)
      } else
        window.scrollBy(
          0,
          el.getBoundingClientRect().top + row.y + row.height * marked.fraction - innerHeight * 0.5,
        )
      if (marked.fraction === undefined) remember(index)
      if (firstY.current !== undefined || marked.fraction === undefined) setFocus(index)
    } else if (firstY.current !== undefined) {
      window.scrollTo(0, firstY.current)
    }
    // RoutePosition also restores y on entry. Give it the corrected pixel
    // position before the first render of thumbnails in the new orientation.
    if (here && (initial !== undefined || firstY.current !== undefined))
      history.replaceState({ ...history.state, dayVisit: visit.key, dayPick: undefined, y: scrollY }, '')
    // WebKit can apply the old portrait scroll *after* popstate, clamped
    // to the new bottom edge. Discard that jump before exposing its rows.
    let restoring = 0
    const protect = () => {
      cancelAnimationFrame(restoring)
      restoring = requestAnimationFrame(() => {
        restoring = 0
      })
    }
    let last = -el.getBoundingClientRect().top
    const scroll = () => {
      if (restoring && anchor.current && scrollY !== anchor.current.y) window.scrollTo(0, anchor.current.y)
      // On rotation the browser may scroll the focused tile before the
      // new rows are ready. Don't replace its precise index with an old row.
      const rect = el.getBoundingClientRect()
      if (!measured(rect)) return
      const offset = -rect.top
      const center = offset + size.height * 0.5
      const row = rows[atHeight(rows, center)]
      // A ruler selection can point inside a row. Preserve it until
      // the visitor resumes scrolling, including at either clamped end.
      const current = anchor.current
      const pinned = current && current.fraction === undefined && Math.abs(scrollY - current.y) <= 1
      // Short days omit the ruler but still hand the visible print to the picker.
      if (row) {
        const position = offset < 0 ? 0 : offset + size.height >= height ? photos.length - 1 : row.start
        onPosition(pinned ? current.index : position)
      }
      if (!pinned) {
        if (row && offset > 0)
          remember(row.start, Math.max(0.02, Math.min(0.98, (center - row.y) / row.height)))
        else anchor.current = undefined
      }
      reveal(offset, pinned ? 0 : offset - last)
      last = offset
    }
    // The viewer keeps this sheet mounted. A rotation can reflow it while
    // the viewer owns history, leaving the underlying y stale on reload.
    const resume = () => {
      const state = history.state
      if (location.hash !== '#/dates/' + visit.date || state?.dayVisit !== visit.key || state.light) return
      const y = anchor.current?.y ?? scrollY
      if (state.y !== y) {
        history.replaceState({ ...state, y }, '')
        protect()
      }
    }
    scroll()
    if (marked && firstY.current !== undefined && firstY.current !== scrollY) protect()
    firstY.current = undefined
    window.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('popstate', resume)
    return () => {
      cancelAnimationFrame(restoring)
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('popstate', resume)
    }
  }, [layout, rows, size, photos, height, onPosition, dense, visit])
  function jump(index: number) {
    const el = sheet.current
    const row = rows.find((r) => r.start <= index && index < r.end)
    if (!row || !el) return
    centerRow(el, row)
    remember(index)
    onPosition(index)
    setFocus(index)
    highlight(index)
    reveal(-el.getBoundingClientRect().top)
  }
  useImperativeHandle(ref, () => ({ jump }), [rows, onPosition])
  useEffect(() => {
    const locate = (event: Event) => {
      const index = photos.findIndex((p) => p.id === (event as CustomEvent).detail)
      if (index < 0) return
      pending.current = index
      jump(index)
    }
    window.addEventListener('day-locate', locate)
    return () => window.removeEventListener('day-locate', locate)
  }, [photos, rows, onPosition])
  useLayoutEffect(() => {
    // The old rows stay mounted until the new window is measured. Remember
    // only a focused tile, never the ruler, viewer or another control.
    if (visible.rows !== rows) {
      const active = document.activeElement
      reflowFocus.current =
        visible.photos === photos && active instanceof HTMLButtonElement && sheet.current?.contains(active)
          ? Number(active.dataset.number)
          : undefined
      return
    }
    const lost = reflowFocus.current
    reflowFocus.current = undefined
    const target =
      pending.current ?? (lost !== undefined && document.activeElement === document.body ? lost : undefined)
    if (target === undefined) return
    const el = sheet.current?.querySelector<HTMLButtonElement>('[data-number="' + target + '"]')
    if (!el) return
    pending.current = undefined
    el.focus({ preventScroll: true })
  })
  const mounted = visible.photos === photos ? visible.rows.slice(visible.start, visible.end) : []
  const first = mounted[0]?.start ?? 0
  const last = mounted.at(-1)?.end ?? photos.length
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
    remember(next)
    onPosition(next)
    highlight(null)
    pending.current = next
    setFocus(next)
    reveal(-sheet.current!.getBoundingClientRect().top)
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
      {mounted.map((row) => (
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
                marked={mark === i}
                open={open}
                photos={photos}
              />
            )
          })}
        </div>
      ))}
    </div>
  )
})
