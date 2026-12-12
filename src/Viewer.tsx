import { useLayoutEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react'
import { ChevronLeft, ChevronRight, ExternalLink, Info, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { Photo } from './types'
import './viewer.css'

type Props = { list: Photo[]; index: number; onClose: () => void; onIndex: (index: number) => void }
type Point = { x: number; y: number }
type Transform = Point & { k: number }
type Gesture = {
  kind: 'tap' | 'pan' | 'pinch' | 'horizontal' | 'vertical'
  start: Point
  time: number
  initial: Transform
  distance: number
}

const original = { x: 0, y: 0, k: 1 }
const gap = 18
const limit = (n: number, range: number) => Math.max(-range, Math.min(range, n))
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const translate = (x: number, y: number) => 'translate3d(' + x + 'px,' + y + 'px,0)'
const between = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

// Use native scrolling for inertia, but mount just the visible thumbnails and a buffer.
function Film({
  list,
  index,
  select,
  wake,
}: Pick<Props, 'list' | 'index'> & {
  select: (i: number) => void
  wake: () => void
}) {
  const el = useRef<HTMLDivElement>(null)
  const step = 49
  const [center, setCenter] = useState(index)
  const [width, setWidth] = useState(0)
  const edge = Math.max((width - list.length * step) / 2, Math.min(0.12 * width, 84))
  const centerOffset = (width - step) / 2 - edge
  const first = Math.max(0, center - 15)
  useLayoutEffect(() => {
    const measure = () => setWidth(el.current!.clientWidth)
    const observer = new ResizeObserver(measure)
    observer.observe(el.current!)
    measure()
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const strip = el.current!
    // A jump can unmount a focused thumbnail. Keep subsequent keys in the modal.
    if (strip.contains(document.activeElement)) strip.closest('dialog')?.focus({ preventScroll: true })
    const left = index * step - centerOffset
    const animate = Math.abs(strip.scrollLeft - left) < strip.clientWidth && !reducedMotion()
    strip.scrollTo({ left, behavior: animate ? 'smooth' : 'instant' })
    if (!animate) setCenter(index)
  }, [index, centerOffset])
  return (
    <div
      ref={el}
      className="pv-film"
      role="group"
      aria-label="照片缩略图"
      onScroll={(e) => {
        wake()
        setCenter(Math.round((e.currentTarget.scrollLeft + centerOffset) / step))
      }}
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
      }}
    >
      <div style={{ width: list.length * step + 2 * edge }}>
        {list.slice(first, center + 16).map((photo, offset) => {
          const n = first + offset
          return (
            <button
              type="button"
              key={photo.id}
              style={{ left: edge + n * step + (step - 44) / 2 }}
              aria-label={'第 ' + (n + 1) + ' 张，' + photo.title}
              aria-current={n === index ? 'true' : undefined}
              tabIndex={n === index ? 0 : -1}
              onClick={() => select(n)}
            >
              <img src={photo.thumb} alt="" draggable="false" />
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Exposure({ photo, active }: { photo: Photo; active: boolean }) {
  const [failed, setFailed] = useState(false)
  return (
    <>
      <img src={photo.thumb} alt="" draggable="false" />
      <img
        src={photo.originalSrc || photo.src}
        alt={typeof photo.metadata?.alt === 'string' && photo.metadata.alt ? photo.metadata.alt : photo.title}
        draggable="false"
        fetchPriority={active ? 'high' : 'low'}
        onLoad={(e) => {
          e.currentTarget.classList.add('pv-loaded')
          setFailed(false)
        }}
        onError={() => setFailed(true)}
      />
      {failed && <span role="status">原图加载失败</span>}
    </>
  )
}

export default function Viewer({ list, index, onIndex, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const spring = useRef<Animation | null>(null)
  const pending = useRef<Point | null>(null)
  const fingers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const idle = useRef(0)
  const tap = useRef<{ time: number; at: Point; timer: number } | null>(null)
  const view = useRef<Transform>(original)
  const [zoom, setZoom] = useState(original)
  const [dragging, setDragging] = useState(false)
  const [awake, setAwake] = useState(true)
  const [details, setDetails] = useState(false)
  const photo = list[index]
  const byline = photo.cloud ? photo.photographerLabel : photo.child
  const download = photo.cloud ? photo.downloadAllowed && photo.downloadSrc : photo.src
  const many = list.length > 1
  const wrap = (n: number) => (n + list.length) % list.length
  const show = awake || details

  function wake() {
    setAwake(true)
    window.clearTimeout(idle.current)
    idle.current = window.setTimeout(() => setAwake(false), 3300)
  }
  function clearTap() {
    window.clearTimeout(tap.current?.timer)
    tap.current = null
  }

  // Pan limits follow the actual contained photo, excluding its letterbox space.
  function magnify(scale: number, start: Point = original, end = start, base = view.current) {
    const frame = track.current!
    const w = frame.clientWidth,
      h = frame.clientHeight
    const contain = Math.min(w / photo.width, h / photo.height)
    const k = Math.max(1, Math.min(8, scale))
    const axis = (a: 'x' | 'y', span: number, size: number) =>
      limit(end[a] - ((start[a] - base[a]) * k) / base.k, Math.max(0, (size * contain * k - span) / 2))
    const next = k === 1 ? original : { k, x: axis('x', w, photo.width), y: axis('y', h, photo.height) }
    view.current = next
    setZoom(next)
  }
  function move(x: number, y: number) {
    spring.current?.cancel()
    track.current!.style.transform = translate(x, y)
  }
  function settle({ x, y }: Point) {
    move(0, 0)
    if (reducedMotion() || !(x || y)) return
    spring.current = track.current!.animate(
      [{ transform: translate(x, y) }, { transform: translate(0, 0) }],
      { duration: 430, easing: 'cubic-bezier(.2,.74,.16,1)' },
    )
  }
  function select(n: number, dir = Math.sign(n - index), drag = 0) {
    if (n === index) {
      settle({ x: drag, y: 0 })
      return
    }
    const stride = track.current!.clientWidth + gap
    const adjacent = n === wrap(index + dir)
    pending.current = { x: adjacent ? dir * stride + drag : 0, y: 0 }
    onIndex(n)
  }
  function step(direction: number, drag = 0) {
    select(wrap(index + direction), direction, drag)
  }

  useLayoutEffect(() => {
    const modal = dialog.current!
    const page = document.documentElement
    const overflow = page.style.overflow
    page.style.overflow = 'hidden'
    modal.showModal()
    modal.focus({ preventScroll: true })
    function resize() {
      view.current = original
      setZoom(original)
    }
    window.addEventListener('resize', resize)
    return () => {
      clearTap()
      window.clearTimeout(idle.current)
      window.removeEventListener('resize', resize)
      page.style.overflow = overflow
      modal.close()
    }
  }, [])

  useLayoutEffect(() => {
    clearTap()
    wake()
    fingers.current.clear()
    gesture.current = null
    setDragging(false)
    view.current = original
    setZoom(original)
    settle(pending.current ?? original)
    pending.current = null
    const stage = track.current!.parentElement!
    const wheel = (e: WheelEvent) => {
      if (!e.deltaY) return
      e.preventDefault()
      magnify(view.current.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0025)), point(e))
    }
    stage.addEventListener('wheel', wheel, { passive: false })
    return () => stage.removeEventListener('wheel', wheel)
  }, [index, photo.id])

  function point(e: { clientX: number; clientY: number }) {
    const rect = dialog.current!.getBoundingClientRect()
    return { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 }
  }
  function down(e: PointerEvent) {
    const pointers = fingers.current
    if (e.button !== 0 || pointers.size >= 2) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, point(e))
    const [a, b] = pointers.values()
    if (b) {
      move(0, 0)
      clearTap()
    }
    gesture.current = {
      kind: b ? 'pinch' : 'tap',
      start: b ? between(a, b) : a,
      initial: view.current,
      distance: b ? Math.max(1, distance(a, b)) : 0,
      time: e.timeStamp,
    }
  }
  function drag(e: PointerEvent) {
    const g = gesture.current
    const pointers = fingers.current
    if (!g || !pointers.has(e.pointerId)) return
    pointers.set(e.pointerId, point(e))
    const [a, b] = pointers.values()
    const x = a.x - g.start.x,
      y = a.y - g.start.y
    if (g.kind === 'tap') {
      if (Math.hypot(x, y) < 7) return
      g.kind = g.initial.k > 1 ? 'pan' : Math.abs(x) > Math.abs(y) ? 'horizontal' : 'vertical'
      clearTap()
    }
    setDragging(true)
    if (g.kind === 'pinch')
      magnify((g.initial.k * distance(a, b)) / g.distance, g.start, between(a, b), g.initial)
    if (g.kind === 'pan') magnify(g.initial.k, g.start, a, g.initial)
    if (g.kind === 'horizontal') move(many ? x : x * 0.18, 0)
    if (g.kind === 'vertical') move(0, y * 0.7)
  }
  function release(e: PointerEvent) {
    const g = gesture.current
    if (!g || !fingers.current.delete(e.pointerId)) return
    const [other] = fingers.current.values()
    if (other) {
      gesture.current = { ...g, kind: 'pan', start: other, initial: view.current }
      return
    }
    gesture.current = null
    setDragging(false)
    const x = point(e).x - g.start.x,
      y = point(e).y - g.start.y
    const elapsed = e.timeStamp - g.time
    const released = e.type === 'pointerup'
    if (g.kind === 'horizontal') {
      const threshold = Math.min(track.current!.clientWidth * 0.18, elapsed < 240 ? 34 : 120)
      if (released && many && Math.abs(x) > threshold) step(-Math.sign(x), x)
      else settle({ x: many ? x : x * 0.18, y: 0 })
    } else if (g.kind === 'vertical') {
      if (released && Math.abs(y) > (elapsed < 240 ? 65 : 135)) onClose()
      else settle({ x: 0, y: y * 0.7 })
    } else if (released && g.kind === 'tap' && elapsed < 500) {
      const prev = tap.current
      clearTap()
      if (prev && e.timeStamp - prev.time < 300 && distance(prev.at, g.start) < 40) {
        magnify(view.current.k > 1 ? 1 : 2.5, g.start)
        return
      }
      const timer = window.setTimeout(() => {
        tap.current = null
        if (details) {
          setDetails(false)
          wake()
        } else if (many && view.current.k === 1 && Math.abs(g.start.x) > track.current!.clientWidth * 0.27)
          step(Math.sign(g.start.x))
        else if (awake) setAwake(false)
        else wake()
      }, 300)
      tap.current = { time: e.timeStamp, at: g.start, timer }
    }
  }
  function keys(e: KeyboardEvent) {
    e.stopPropagation()
    if (e.altKey || e.ctrlKey || e.metaKey) return
    switch (e.key) {
      case 'ArrowRight':
        step(1)
        break
      case 'ArrowLeft':
        step(-1)
        break
      case 'Home':
        select(0)
        break
      case 'End':
        select(list.length - 1)
        break
      case '+':
      case '=':
        magnify(zoom.k * 1.6)
        break
      case '-':
        magnify(zoom.k / 1.6)
        break
      case '0':
        magnify(1)
        break
      case 'i':
        setDetails(!details)
        break
      case 'Escape':
        if (details) setDetails(false)
        else if (zoom.k > 1) magnify(1)
        else onClose()
        break
      default:
        return
    }
    wake()
    e.preventDefault()
  }
  const number = (i: number) => String(i).padStart(2, '0')
  return (
    <dialog
      ref={dialog}
      className="pv"
      aria-label="查看照片"
      data-show={show}
      onKeyDown={keys}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onFocusCapture={wake}
      onPointerMove={(e) => {
        if (e.pointerType === 'mouse' && !e.buttons) wake()
      }}
    >
      <div
        className="pv-stage"
        data-zoomed={zoom.k > 1}
        data-dragging={dragging}
        onPointerDown={down}
        onPointerMove={drag}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div className="pv-track" ref={track}>
          {(many ? [-1, 0, 1] : [0]).map((slot) => {
            const item = list[wrap(index + slot)]
            return (
              <div
                className="pv-slide"
                aria-hidden={slot !== 0}
                key={list.length === 2 ? item.id + '/' + slot : item.id}
                style={{ left: 'calc(' + slot * 100 + '% + ' + slot * gap + 'px)' }}
              >
                <div
                  style={{
                    transform: !slot ? translate(zoom.x, zoom.y) + ' scale(' + zoom.k + ')' : undefined,
                  }}
                >
                  <Exposure photo={item} active={!slot} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
      <div className="pv-controls">
        <div className="pv-bar">
          <div className="pv-heading" aria-live="polite" aria-atomic="true">
            <span>
              {number(index + 1)} <i>/</i> {number(list.length)}
            </span>
            <div>
              <strong>{photo.title}</strong>
              <time dateTime={photo.date}>{photo.date.replaceAll('-', '.')}</time>
            </div>
          </div>
          {zoom.k > 1 && (
            <button aria-label="恢复原幅" onClick={() => magnify(1)}>
              <RotateCcw />
            </button>
          )}
          <button aria-label="缩小" disabled={zoom.k === 1} onClick={() => magnify(zoom.k / 1.6)}>
            <ZoomOut />
          </button>
          <button aria-label="放大" disabled={zoom.k === 8} onClick={() => magnify(zoom.k * 1.6)}>
            <ZoomIn />
          </button>
          <button
            aria-label="照片信息"
            aria-expanded={details}
            onClick={() => {
              setDetails(!details)
              wake()
            }}
          >
            <Info />
          </button>
          <button aria-label="关闭" onClick={onClose}>
            <X />
          </button>
        </div>
        {many && (
          <>
            <button className="pv-prev" aria-label="上一张" onClick={() => step(-1)}>
              <ChevronLeft />
            </button>
            <button className="pv-next" aria-label="下一张" onClick={() => step(1)}>
              <ChevronRight />
            </button>
            <Film list={list} index={index} select={select} wake={wake} />
          </>
        )}
      </div>
      {details && (
        <aside className="pv-info">
          <p>
            {photo.category === 'teacher' ? '我的镜头' : '小小摄影师'}
            {byline && '　/　' + byline}
          </p>
          <h2>{photo.title}</h2>
          <time dateTime={photo.date}>{photo.date.replaceAll('-', '.')}</time>
          {photo.caption && <p>{photo.caption}</p>}
          {photo.creator && <p>作品创作　{photo.creator.name}</p>}
          {!!photo.subjects?.length && <p>出镜　{photo.subjects.map((person) => person.name).join('、')}</p>}
          {download && (
            <a href={download} target="_blank" rel="noopener noreferrer">
              {photo.cloud ? '下载照片' : '查看原图'}　{photo.width} × {photo.height}{' '}
              <ExternalLink size={14} />
            </a>
          )}
        </aside>
      )}
    </dialog>
  )
}
