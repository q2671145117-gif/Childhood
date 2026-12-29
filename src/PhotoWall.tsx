import { TileProof } from './ProofLoss'
import {
  memo,
  useCallback,
  useId,
  useMemo,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react'
import { Minus, Plus, Move, LocateFixed, CalendarDays, ChevronDown } from 'lucide-react'
import type { GalleryProps, Photo } from './types'
import { wallLayout } from './wallLayout'
import './wall.css'

function Doodle({ kind }: { kind: number }) {
  return (
    <svg
      className="doodle"
      viewBox="0 0 100 100"
      fill="none"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === 0 ? (
        <g stroke="#edaa32">
          <path d="M49 24C15 18 14 79 50 75C84 73 81 22 49 24M47 13L46 2M73 18L81 8M84 41L96 38M80 67L90 74M64 83L69 95M36 85L32 96M16 71L6 77M13 48L2 45M21 22L10 14M39 43v4M59 42v4M40 57q10 12 19-1" />
        </g>
      ) : kind === 1 ? (
        <path stroke="#799cc3" d="M5 46L95 10L65 85L45 57L33 74L31 51L95 10L45 57M31 51L5 46M33 74L45 57" />
      ) : kind === 2 ? (
        <path
          stroke="#ce8163"
          d="M45 86C27 67 3 50 12 29C20 9 46 19 48 39C55 16 86 9 89 32C94 54 63 67 45 86"
        />
      ) : kind === 3 ? (
        <g stroke="#77945f">
          <path d="M48 88Q58 50 42 22M48 57Q14 62 12 31Q40 28 48 57M51 71Q52 38 87 39Q85 69 51 71" />
          <path d="M40 87L58 88" />
        </g>
      ) : (
        <g stroke="#ca8766">
          <path d="M50 51C28 4 2 10 9 39Q10 54 28 56C2 83 36 96 49 64C63 99 91 80 76 56C104 36 85 1 61 30Q55 36 50 51Z" />
          <path d="M50 65Q53 34 39 23M51 54Q50 29 61 18" />
        </g>
      )}
    </svg>
  )
}

type Point = { x: number; y: number }
type View = Point & { zoom: number; target?: string; span?: Point }
const origin: View = { x: 0, y: 0, zoom: 1 }
const minZoom = 0.5,
  maxZoom = 2
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const padding = 0.24

// Offset and extents are measured in cells. Thus the same position can be
// restored after resizing without depending on device pixels or old DOM nodes.
function axis(offset: number, count: number, span: number, previous = span) {
  const margin = Math.min(padding, span * 0.2)
  if (span >= count + 2 * margin) return (count - span) / 2
  // Keep an edge against the same side of the paper. Away from the edges
  // the visitor's point of interest is at the centre of the viewport.
  if (previous !== span && offset !== 0) {
    if (previous >= count) return (count - span) / 2
    if (offset > 0) offset += (previous - span) * (offset + previous >= count ? 1 : 0.5)
    // A zoomed phone in landscape may fit less than one row. Keep the
    // nearest print in the opening instead of showing the gap between rows.
    if (span < 1 && previous >= 1) offset = Math.floor(offset + span / 2) + (1 - span) / 2
  }
  return clamp(offset, -margin, count + margin - span)
}
function frame(value: number, count: number, span: number) {
  // Keep a small collection centered, and leave room for tape at the edges.
  if (span >= count) return (count - span) / 2
  return clamp(value - span / 2, Math.min(0, value - 0.56), Math.max(count - span, value + 0.56 - span))
}
function remember(view: View | undefined, wallChoice?: number) {
  if (location.hash !== '#/kids/wall' || history.state?.light) return
  const position = view && {
    wallX: view.x,
    wallY: view.y,
    wallZoom: view.zoom,
    wallTarget: view.target,
    wallSpan: view.span,
  }
  history.replaceState({ ...history.state, ...position, wallChoice }, '')
}

// Keep the image, tape and line drawing mounted while the paper moves.
const Pin = memo(function Pin({
  photo,
  index,
  x,
  y,
  pitch,
  visible,
  marked,
  located,
  inspect,
}: {
  photo: Photo
  index: number
  x: number
  y: number
  pitch: number
  visible: boolean
  marked: boolean
  located: boolean
  inspect: (i: number, detail: number) => void
}) {
  return (
    <div
      className={'pin' + (index % 2 ? ' odd' : '') + (marked ? ' marked' : '')}
      style={
        {
          left: (x - 0.35) * pitch,
          top: (y - 0.405) * pitch * 0.9,
          width: pitch * 0.7,
          '--tilt': [-7, 5, -4, 8, -3, 7, -6, 4][index % 8] + 'deg',
          '--delay': -(index % 5) * 1.3 + 's',
          '--tape': ['#eac473bf', '#d29983a1', '#a5beb6a8'][index % 3],
        } as CSSProperties
      }
    >
      <button className="instant" tabIndex={visible ? 0 : -1} onClick={(e) => inspect(index, e.detail)}>
        <span className="instant-paper" data-date={marked ? photo.date.replaceAll('-', '.') : undefined}>
          <TileProof
            photo={photo}
            draggable="false"
            data-print-source={photo.id}
            src={photo.thumb}
            alt=""
            decoding="async"
            fetchPriority={marked ? 'high' : visible ? 'auto' : 'low'}
            onLoad={(e) => e.currentTarget.classList.add('ready')}
          />
          <span className={/^\d{4}-\d{2}-\d{2}\s*[·•]\s*\d+$/.test(photo.title) ? 'instant-log' : undefined}>
            {photo.title}
          </span>
          <small>{photo.child}</small>
        </span>
      </button>
      {index % 3 === 0 && <Doodle kind={(index / 3) % 5} />}
      {(marked || located) && (
        <svg className="wall-pencil" viewBox="0 0 150 26" fill="none" aria-hidden="true">
          <path
            pathLength="1"
            d="M5 16Q48 4 142 11Q71 12 44 19"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  )
})

const DateJump = memo(function DateJump({
  photos,
  target,
  jump,
}: Pick<GalleryProps, 'photos'> & {
  target?: string
  jump: (i: number) => void
}) {
  // Index dates once. Keep the gallery's sequence for both the wall and the viewer.
  const days = useMemo(() => {
    const byDate = new Map<string, { first: number; count: number }>()
    photos.forEach(({ date }, i) => {
      if (!date) return
      const day = byDate.get(date)
      if (day) day.count++
      else byDate.set(date, { first: i, count: 1 })
    })
    return [...byDate].sort(([a], [b]) => b.localeCompare(a))
  }, [photos])
  const options = useMemo(
    () =>
      days.map(([date, day]) => (
        <option key={date} value={day.first}>
          {date}　{day.count} 张
        </option>
      )),
    [days],
  )
  if (days.length < 2) return null
  const selected = target && days.find(([, day]) => photos[day.first].id === target)
  return (
    <label className="wall-jump" title="跳到这一天的第一张作品">
      <CalendarDays size={16} aria-hidden="true" />
      {selected ? <time dateTime={selected[0]}>{selected[0].replaceAll('-', '.')}</time> : '按日期找'}
      <ChevronDown size={14} aria-hidden="true" />
      <select
        aria-label="按拍摄日定位画布"
        value={selected ? selected[1].first : ''}
        onChange={(e) => jump(Number(e.target.value))}
      >
        <option value="" disabled>
          选择拍摄日
        </option>
        {options}
      </select>
    </label>
  )
})

// The map owns its moving frame. Until release the paper, the print window
// and the saved location all stay exactly where the reader left them.
function WallMap({
  photos,
  layout,
  view,
  w,
  h,
  place,
}: Pick<GalleryProps, 'photos'> & {
  layout: ReturnType<typeof wallLayout>
  view: View
  w: number
  h: number
  place: (point: Point, photoId: string) => void
}) {
  const { cols, rows, row } = layout
  const marks = useId()
  const pointer = useRef<{ id: number; rect: DOMRect } | null>(null)
  const [aim, preview] = useState<Point | null>(null)
  const width = cols + 2 * padding
  const height = rows + 2 * padding
  function cancel() {
    pointer.current = null
    preview(null)
  }
  useLayoutEffect(() => {
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', cancel)
    return () => {
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', cancel)
    }
  }, [])
  useLayoutEffect(() => {
    if (pointer.current) cancel()
  }, [view, photos, w, h])
  function locate(e: PointerEvent<HTMLButtonElement>, rect: DOMRect) {
    return {
      x: axis(((e.clientX - rect.left) / rect.width) * width - padding - w / 2, cols, w),
      y: axis(((e.clientY - rect.top) / rect.height) * height - padding - h / 2, rows, h),
    }
  }
  function interrupt(e: PointerEvent<HTMLButtonElement>) {
    if (pointer.current?.id === e.pointerId) cancel()
  }
  // A row can have fewer prints and wider spacing. Look up the addressed
  // cell directly, including when it lies far outside the mounted window.
  function cell(point: Point) {
    const { first, length, spacing } = row(clamp(Math.floor(point.y + h / 2), 0, rows - 1))
    return first + clamp(Math.floor((point.x + w / 2) / spacing), 0, length - 1)
  }
  function land(point: Point) {
    cancel()
    place(point, photos[cell(point)].id)
  }
  const x = (aim ?? view).x + w / 2
  const y = (aim ?? view).y + h / 2
  const index = cell(aim ?? view)
  const date = photos[index].date
  const box = [-padding, -padding, width, height].join(' ')
  function chart(large: boolean) {
    const pattern = large ? marks + '-detail' : marks
    const cluster = Math.max(1, Math.ceil(cols / (large ? 24 : 12)), Math.ceil(rows / (large ? 16 : 8)))
    // Keep the frame legible at very high zoom, even in the outer corners.
    const fw = clamp(w, width * (large ? 0.04 : 0.11), width * 0.96)
    const fh = clamp(h, height * (large ? 0.07 : 0.16), height * 0.94)
    const left = clamp(x, width * 0.02 - padding + fw / 2, cols + padding - width * 0.02 - fw / 2)
    const top = clamp(y, height * 0.03 - padding + fh / 2, rows + padding - height * 0.03 - fh / 2)
    return (
      <svg viewBox={box} preserveAspectRatio="none" aria-hidden>
        <defs>
          <pattern
            id={pattern}
            width={cols / Math.ceil(cols / cluster)}
            height={rows / Math.ceil(rows / cluster)}
            viewBox="0 0 1 1"
            preserveAspectRatio="none"
            patternUnits="userSpaceOnUse"
          >
            <rect x=".17" y=".15" width=".66" height=".7" rx=".09" fill={large ? '#d1c6b4' : '#c4bba9'} />
          </pattern>
        </defs>
        <rect width={cols} height={rows} fill={'url(#' + pattern + ')'} />
        {large && (
          <path
            d={`M${view.x + w / 2} ${view.y + h / 2} L${left} ${top}`}
            fill="none"
            stroke="#896332"
            strokeDasharray="2 4"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <rect
          className="wall-sight"
          x={left - fw / 2}
          y={top - fh / 2}
          width={fw}
          height={fh}
          vectorEffect="non-scaling-stroke"
        />
        {large && (
          <ellipse
            cx={left}
            cy={top}
            rx={width * 0.013}
            ry={height * 0.023}
            fill="#945917"
            stroke="#fffefa"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
    )
  }
  return (
    <div className="wall-locator">
      <button
        className="wall-map"
        aria-label="定位画布，点按或拖动跳转"
        aria-description={`第${index + 1}张，${date}。方向键平移，加减键缩放，回车定位中央。`}
        title="拖动预览，松开定位"
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0 || pointer.current) return
          e.currentTarget.focus({ preventScroll: true })
          e.currentTarget.setPointerCapture(e.pointerId)
          const rect = e.currentTarget.getBoundingClientRect()
          pointer.current = { id: e.pointerId, rect }
          preview(locate(e, rect))
        }}
        onPointerMove={(e) => {
          if (pointer.current?.id === e.pointerId) preview(locate(e, pointer.current.rect))
        }}
        onPointerUp={(e) => {
          if (pointer.current?.id !== e.pointerId) return
          // A fast release can be one or more cells past the last move.
          land(locate(e, pointer.current.rect))
        }}
        onPointerCancel={interrupt}
        onLostPointerCapture={interrupt}
        onBlur={cancel}
        onKeyDown={(e) => {
          if (!pointer.current) return
          cancel()
          if (e.key === 'Escape') e.preventDefault()
        }}
        onClick={(e) => {
          if (!e.detail) land({ x: (cols - w) / 2, y: (rows - h) / 2 })
        }}
      >
        {chart(false)}
      </button>
      {aim && (
        <output className="wall-sample" aria-hidden>
          {chart(true)}
          <span>
            <time dateTime={date}>{date.replaceAll('-', ' . ')}</time>
            <b>
              {index + 1} / {photos.length}
            </b>
          </span>
        </output>
      )}
    </div>
  )
}

export default function PhotoWall({ photos, open }: GalleryProps) {
  const wall = useRef<HTMLDivElement>(null)
  const plane = useRef<HTMLDivElement>(null)
  const flight = useRef<Animation | undefined>(undefined)
  const fingers = useRef(new Map<number, Point>())
  const moved = useRef(false)
  const [size, resize] = useState({ width: 0, height: 0 })
  const [view, show] = useState<View & { located?: string }>(() => ({
    x: history.state?.wallX ?? 0,
    y: history.state?.wallY ?? 0,
    zoom: history.state?.wallZoom ?? 1,
    target: history.state?.wallTarget,
    span: history.state?.wallSpan,
  }))
  const current = useRef(view)
  const { width, height } = size
  const layout = useMemo(() => wallLayout(photos.length), [photos.length])
  const { rows, cols, row, center } = layout
  const pitch = Math.min(
    width < 720 ? clamp(width / 2, 164, 288) : clamp(width * 0.25, 284, 550),
    Math.max(164, height * 0.98),
  )
  const rise = pitch * 0.9
  function bounded(v: View): View {
    const span = { x: width / pitch / v.zoom, y: height / rise / v.zoom }
    return {
      zoom: v.zoom,
      target: v.target,
      span,
      x: axis(v.x, cols, span.x, v.span?.x),
      y: axis(v.y, rows, span.y, v.span?.y),
    }
  }
  function update(v: View, save = false, located?: string) {
    flight.current?.cancel()
    current.current = bounded(v)
    // A pencil mark indicates the landing without snapping the view to a
    // date or changing the saved centre on rotation.
    show(located === undefined ? current.current : { ...current.current, located })
    if (save) remember(current.current)
  }
  useLayoutEffect(() => {
    const el = wall.current!
    const measure = () => resize({ width: el.clientWidth, height: el.clientHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => {
      observer.disconnect()
      flight.current?.cancel()
    }
  }, [])
  const framed = useCallback(
    (i: number, zoom: number): View => {
      const point = center(i)
      return {
        x: frame(point.x, cols, width / pitch / zoom),
        y: frame(point.y, rows, height / rise / zoom),
        zoom,
        target: photos[i].id,
      }
    },
    [width, height, pitch, rise, rows, cols, photos, center],
  )
  // Project the last deliberate position before mounting pins. A temporary
  // clamp in landscape must not become the starting point back in portrait.
  const placed = !!width && !!height
  const fitted = useMemo(() => {
    if (!placed) return view
    const target = view.target ? photos.findIndex((photo) => photo.id === view.target) : -1
    return bounded(target < 0 ? view : framed(target, view.zoom))
  }, [view, placed, photos, framed])
  useLayoutEffect(() => {
    flight.current?.cancel()
    current.current = fitted
  }, [width, height, cols, rows, framed])

  // Move an existing world point to a new screen point, including during pinch.
  function transform(from: Point, to: Point, scale: number, save = false) {
    const v = current.current
    const zoom = clamp(v.zoom * scale, minZoom, maxZoom)
    update(
      {
        x: v.x + (from.x / v.zoom - to.x / zoom) / pitch,
        y: v.y + (from.y / v.zoom - to.y / zoom) / rise,
        zoom,
      },
      save,
    )
  }
  function zoomBy(scale: number) {
    const v = current.current
    if (v.target) {
      const i = photos.findIndex((photo) => photo.id === v.target)
      if (i >= 0) return update(framed(i, clamp(v.zoom * scale, minZoom, maxZoom)), true)
    }
    const center = { x: width / 2, y: height / 2 }
    transform(center, center, scale, true)
  }
  function point(e: MouseEvent | PointerEvent) {
    const rect = wall.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || fingers.current.size >= 2) return
    flight.current?.cancel()
    moved.current = !!fingers.current.size
    fingers.current.set(e.pointerId, point(e))
    // Let an ordinary tap keep the button as its click target. Transfer capture
    // to the paper on drag, as its original card may scroll out of the window.
    if (moved.current) {
      for (const pointer of fingers.current.keys()) e.currentTarget.setPointerCapture(pointer)
    } else {
      const target = (e.target as Element).closest('button') ?? e.currentTarget
      target.setPointerCapture(e.pointerId)
    }
  }
  function drag(e: PointerEvent<HTMLDivElement>) {
    const active = fingers.current
    const prev = active.get(e.pointerId)
    if (!prev) return
    const next = point(e)
    if (!moved.current && distance(prev, next) < 5) return
    moved.current = true
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId)
    const other = [...active.values()].find((pt) => pt !== prev)
    active.set(e.pointerId, next)
    if (other)
      transform(
        midpoint(prev, other),
        midpoint(next, other),
        distance(next, other) / Math.max(1, distance(prev, other)),
      )
    else transform(prev, next, 1)
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    if (fingers.current.delete(e.pointerId) && moved.current) remember(current.current)
  }
  useLayoutEffect(() => {
    const el = wall.current!
    let timer: number | undefined
    function flush() {
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
        remember(current.current)
      }
    }
    function wheel(e: WheelEvent) {
      if (!width || document.querySelector('dialog[open],.expanded')) return
      e.preventDefault()
      const cursor = point(e)
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        transform(cursor, { x: cursor.x - (e.deltaX || delta), y: cursor.y }, 1)
      } else transform(cursor, cursor, Math.exp(-delta * (e.ctrlKey ? 0.009 : 0.0019)))
      clearTimeout(timer)
      timer = window.setTimeout(flush, 120)
    }
    function key(e: KeyboardEvent) {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open],.expanded') ||
        e.target instanceof HTMLSelectElement
      )
        return
      const v = current.current
      const step = 0.75 / v.zoom
      switch (e.key) {
        case 'ArrowLeft':
          update({ ...v, target: undefined, x: v.x - step }, true)
          break
        case 'ArrowRight':
          update({ ...v, target: undefined, x: v.x + step }, true)
          break
        case 'ArrowUp':
          update({ ...v, target: undefined, y: v.y - step }, true)
          break
        case 'ArrowDown':
          update({ ...v, target: undefined, y: v.y + step }, true)
          break
        case 'Home':
        case '0':
          update(origin, true)
          break
        case 'End':
          update({ x: cols, y: rows, zoom: v.zoom }, true)
          break
        case '+':
        case '=':
          zoomBy(1.2)
          break
        case '-':
          zoomBy(1 / 1.2)
          break
        default:
          return
      }
      e.preventDefault()
    }
    el.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', flush, true)
    return () => {
      clearTimeout(timer)
      el.removeEventListener('wheel', wheel)
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', flush, true)
    }
  }, [width, height, cols, rows, framed])

  const { x, y, zoom } = fitted
  const dx = pitch * zoom,
    dy = rise * zoom
  const w = width / dx,
    h = height / dy
  const inspect = useCallback(
    (i: number, detail: number) => {
      if (!detail || !moved.current) {
        // Inspecting a print is not a pan. Keep the saved viewport even
        // when rotation has temporarily clamped one edge of the paper.
        remember(undefined, i)
        open(photos, i)
      }
    },
    [photos, open],
  )

  const jump = useCallback(
    (i: number) => {
      const previous = current.current
      const dx = pitch * previous.zoom,
        dy = rise * previous.zoom
      update(framed(i, previous.zoom), true)
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
      // For far dates, turn directly to the new area. Never load all intervening rows.
      const vx = (current.current.x - previous.x) * dx
      const vy = (current.current.y - previous.y) * dy
      const near = Math.abs(vx) < dx * 0.9 && Math.abs(vy) < dy * 0.9
      const scale = near ? 1 : 42 / Math.hypot(vx, vy)
      flight.current = plane.current?.animate(
        [
          { translate: vx * scale + 'px ' + vy * scale + 'px', opacity: near ? 1 : 0.15 },
          { translate: '0px 0px', opacity: 1 },
        ],
        { duration: 540, easing: 'cubic-bezier(.22,.68,.24,1)' },
      )
    },
    [framed, pitch, rise],
  )

  const pins = []
  // A print brought in from another room may be far from the origin.
  // Resolve its cell at the measured zoom before issuing image requests.
  // At most one extra row and column surround the viewport.
  for (let r = Math.max(0, Math.floor(y) - 1); placed && r < Math.min(rows, Math.ceil(y + h) + 1); r++) {
    const { first, length, spacing } = row(r)
    for (
      let c = Math.max(0, Math.floor(x / spacing) - 1);
      c < Math.min(length, Math.ceil((x + w) / spacing) + 1);
      c++
    ) {
      const i = first + c,
        photo = photos[i]
      const pt = center(i)
      pins.push(
        <Pin
          key={photo.id}
          photo={photo}
          index={i}
          pitch={pitch}
          x={pt.x}
          y={pt.y}
          visible={pt.x > x && pt.x < x + w && pt.y > y && pt.y < y + h}
          marked={photo.id === view.target}
          located={photo.id === view.located}
          inspect={inspect}
        />,
      )
    }
  }
  return (
    <>
      <div
        className="wall"
        ref={wall}
        role="region"
        aria-label="照片画布，可拖动浏览、双指缩放，或用方向键平移，加减键缩放，Home 回到起点"
        style={{
          backgroundPosition: -dx * x + 'px ' + -dy * y + 'px',
          backgroundSize: 26 * zoom + 'px ' + 26 * zoom + 'px',
        }}
        onPointerDown={down}
        onPointerMove={drag}
        onPointerCancel={up}
        onPointerUp={up}
      >
        <div
          className="wall-plane"
          ref={plane}
          style={{ transform: 'translate3d(' + -dx * x + 'px,' + -dy * y + 'px,0) scale(' + zoom + ')' }}
        >
          {pins}
        </div>
      </div>
      <div className="wall-tools">
        <div className="wall-atlas">
          <WallMap
            photos={photos}
            layout={layout}
            view={fitted}
            w={w}
            h={h}
            place={(point, id) => update({ ...point, zoom }, true, id)}
          />
          <div className="wall-route">
            <DateJump photos={photos} target={view.target} jump={jump} />
            <span className="wall-mobile-hint">拖动 · 双指缩放</span>
          </div>
        </div>
        <span className="wall-instruction">
          <Move size={16} /> 拖动画布 · <span>滚轮缩放 · </span>轻触看原幅
        </span>
        <div className="wall-zoom">
          <button aria-label="缩小画布" disabled={zoom <= minZoom} onClick={() => zoomBy(1 / 1.2)}>
            <Minus />
          </button>
          <button
            title="恢复原始比例"
            aria-label={Math.round(zoom * 100) + '%，恢复原始比例'}
            onClick={() => zoomBy(1 / zoom)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button aria-label="放大画布" disabled={zoom >= maxZoom} onClick={() => zoomBy(1.2)}>
            <Plus />
          </button>
          <button title="回到画布起点" aria-label="回到画布起点" onClick={() => update(origin, true)}>
            <LocateFixed />
          </button>
        </div>
      </div>
    </>
  )
}
