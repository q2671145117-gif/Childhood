import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { Minus, Plus, Move, LocateFixed } from 'lucide-react'
import type { GalleryProps } from './types'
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
type View = Point & { zoom: number }
const origin: View = { x: 0, y: 0, zoom: 1 }
const minZoom = 0.5,
  maxZoom = 2
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const padding = 0.24

// Offset and extents are measured in cells. Thus the same position can be
// restored after resizing without depending on device pixels or old DOM nodes.
function axis(offset: number, count: number, span: number) {
  const margin = Math.min(padding, span * 0.2)
  return span >= count + 2 * margin ? (count - span) / 2 : clamp(offset, -margin, count + margin - span)
}
function remember({ x, y, zoom }: View) {
  if (location.hash === '#/kids' && !history.state?.light)
    history.replaceState({ ...history.state, wallX: x, wallY: y, wallZoom: zoom }, '')
}
export default function PhotoWall({ photos, open }: GalleryProps) {
  const wall = useRef<HTMLDivElement>(null)
  const fingers = useRef(new Map<number, Point>())
  const moved = useRef(false)
  const [size, resize] = useState({ width: 0, height: 0 })
  const [view, show] = useState<View>(() => ({
    x: history.state?.wallX ?? 0,
    y: history.state?.wallY ?? 0,
    zoom: history.state?.wallZoom ?? 1,
  }))
  const current = useRef(view)
  const { width, height } = size
  const count = photos.length
  const rows = Math.ceil(count / Math.round(Math.sqrt(count * 1.4)))
  const cols = Math.ceil(count / rows)
  const pitch = width < 720 ? clamp(width * 0.67, 234, 292) : clamp(width * 0.265, 310, 550)
  const rise = pitch * 0.9
  function bounded(v: View): View {
    return {
      zoom: v.zoom,
      x: axis(v.x, cols, width / pitch / v.zoom),
      y: axis(v.y, rows, height / rise / v.zoom),
    }
  }
  function update(v: View, save = false) {
    current.current = bounded(v)
    show(current.current)
    if (save) remember(current.current)
  }
  useLayoutEffect(() => {
    const el = wall.current!
    const measure = () => resize({ width: el.clientWidth, height: el.clientHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (width && height) update(current.current)
  }, [width, height, cols, rows])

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
    const center = { x: width / 2, y: height / 2 }
    transform(center, center, scale, true)
  }
  function point(e: MouseEvent | PointerEvent) {
    const rect = wall.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || fingers.current.size >= 2) return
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
          update({ ...v, x: v.x - step }, true)
          break
        case 'ArrowRight':
          update({ ...v, x: v.x + step }, true)
          break
        case 'ArrowUp':
          update({ ...v, y: v.y - step }, true)
          break
        case 'ArrowDown':
          update({ ...v, y: v.y + step }, true)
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
  }, [width, height, cols, rows])

  const { x, y, zoom } = view
  const dx = pitch * zoom,
    dy = rise * zoom
  const w = width / dx,
    h = height / dy
  const pins = []
  // Distribute short rows throughout the atlas so there is no large empty
  // corner at the end. At most one extra row and column surround the viewport.
  for (let r = Math.max(0, Math.floor(y) - 1); r < Math.min(rows, Math.ceil(y + h) + 1); r++) {
    const start = Math.round((r * count) / rows)
    const length = Math.round(((r + 1) * count) / rows) - start
    const spacing = cols / length
    for (
      let c = Math.max(0, Math.floor(x / spacing) - 1);
      c < Math.min(length, Math.ceil((x + w) / spacing) + 1);
      c++
    ) {
      const i = start + c,
        p = photos[i]
      const cx = (c + 0.5) * spacing + [-0.025, 0.02, -0.03, 0.02, 0.045, -0.035, 0.02][i % 7]
      const cy = r + 0.53 + [0, 0.105, -0.055, 0.07, -0.06, 0.065, -0.09, 0.03][i % 8]
      const visible = cx > x && cx < x + w && cy > y && cy < y + h
      pins.push(
        <div
          className={'pin' + (i % 2 ? ' odd' : '')}
          key={p.id}
          style={
            {
              left: (cx - 0.35) * pitch,
              top: (cy - 0.405) * rise,
              width: pitch * 0.7,
              '--tilt': [-7, 5, -4, 8, -3, 7, -6, 4][i % 8] + 'deg',
              '--delay': -(i % 5) * 1.3 + 's',
              '--tape': ['#eac473bf', '#d29983a1', '#a5beb6a8'][i % 3],
            } as CSSProperties
          }
        >
          <button
            className="instant"
            tabIndex={visible ? 0 : -1}
            onClick={(e) => {
              if (!e.detail || !moved.current) {
                remember(current.current)
                open(photos, i)
              }
            }}
          >
            <span className="instant-paper">
              <img draggable="false" src={p.thumb} alt="" />
              <span>{p.title}</span>
              <small>{p.child}</small>
            </span>
          </button>
          {i % 3 === 0 && <Doodle kind={(i / 3) % 5} />}
        </div>,
      )
    }
  }
  function locate(e: PointerEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    update({
      x: ((e.clientX - rect.left) / rect.width) * (cols + 2 * padding) - padding - w / 2,
      y: ((e.clientY - rect.top) / rect.height) * (rows + 2 * padding) - padding - h / 2,
      zoom,
    })
  }
  const mapWidth = cols + 2 * padding,
    mapHeight = rows + 2 * padding
  return (
    <>
      <div
        className="wall"
        ref={wall}
        role="region"
        aria-label="照片画布，可用方向键平移，加减键缩放，Home 回到起点"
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
          style={{ transform: 'translate3d(' + -dx * x + 'px,' + -dy * y + 'px,0) scale(' + zoom + ')' }}
        >
          {pins}
        </div>
      </div>
      <div className="wall-tools">
        <button
          className="wall-map"
          aria-label="定位画布，点按或拖动跳转"
          title="点按或拖动跳转"
          onPointerDown={(e) => {
            if (!e.button) {
              e.currentTarget.setPointerCapture(e.pointerId)
              locate(e)
            }
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) locate(e)
          }}
          onLostPointerCapture={() => remember(current.current)}
          onClick={(e) => {
            if (!e.detail) update({ x: (cols - w) / 2, y: (rows - h) / 2, zoom }, true)
          }}
        >
          <svg
            aria-hidden="true"
            viewBox={[-padding, -padding, mapWidth, mapHeight].join(' ')}
            preserveAspectRatio="none"
          >
            <defs>
              <pattern id="wall-marks" width="1" height="1" patternUnits="userSpaceOnUse">
                <rect x=".17" y=".15" width=".66" height=".7" rx=".09" fill="#c4bba9" />
              </pattern>
            </defs>
            <rect width={cols} height={rows} fill="url(#wall-marks)" />
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              vectorEffect="non-scaling-stroke"
              stroke="#9d7437"
              fill="#ecc36566"
              strokeWidth="1.5"
            />
          </svg>
        </button>
        <span className="wall-instruction">
          <Move size={16} /> 拖动画布 · <span>滚轮缩放 · </span>轻触看原幅
        </span>
        <span className="wall-mobile-hint">
          拖动浏览
          <br />
          双指缩放
        </span>
        <div className="wall-zoom">
          <button aria-label="缩小画布" disabled={zoom <= minZoom} onClick={() => zoomBy(1 / 1.2)}>
            <Minus />
          </button>
          <button title="恢复原始比例" aria-label="恢复原始比例" onClick={() => zoomBy(1 / zoom)}>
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
