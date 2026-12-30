import { Proof, useExposure } from './Proof'
import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent, type KeyboardEvent } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Info,
  Maximize,
  Minimize,
  RotateCcw,
  ScanSearch,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { tray, useSelection } from './selection'
import { Star } from './Star'
import { daySelection } from './sheetVisits'
import type { Photo } from './types'
import { canPrefetch } from './network'
import { Film } from './ViewerFilm'
import { Viewfinder } from './Viewfinder'
import { Loupe, type Lens } from './Loupe'
import { paper, type Inspection } from './lensGeometry'
import { useProjection, PlayButton, type FrameReadiness } from './Projector'
import { useFullView } from './useFullView'
import { liftPrint } from './printLift'
import './viewer.css'

type Props = {
  autoplay?: boolean
  pickedAt?: number
  returning: () => boolean
  restoreSlide?: boolean
  fromTray?: boolean
  list: Photo[]
  index: number
  onClose: () => void
  onScreening?: (fromPick?: string) => void
  onPassage?: (photo: Photo) => void
  onDay?: (photo: Photo) => void
  onIndex: (index: number) => void
}
type Point = { x: number; y: number }
type Transform = Point & { k: number }
type Gesture = {
  kind: 'tap' | 'pan' | 'pinch' | 'horizontal' | 'vertical' | 'lens'
  start: Point
  time: number
  initial: Transform
  distance: number
}

const original = { x: 0, y: 0, k: 1 }
const finderScale = 1.2
const gap = 18
const limit = (n: number, range: number) => Math.max(-range, Math.min(range, n))
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const translate = (x: number, y: number) => 'translate3d(' + x + 'px,' + y + 'px,0)'
const between = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

// The film ruler is quick for browsing. Beyond a few hundred frames, one
// pixel on a phone spans several prints. Offer an exact frame number too.
function FrameNumber({ list, index, go }: { list: Photo[]; index: number; go: (n: number) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [entry, change] = useState(String(index + 1))
  const digits = entry.normalize('NFKC').trim()
  const frame = /^\d+$/.test(digits) ? Number(digits) - 1 : -1
  const candidate = list[frame]
  const [proof, expose] = useState(list[index])
  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true })
    input.current?.select()
  }, [])
  useLayoutEffect(() => {
    if (!candidate) return
    const timer = window.setTimeout(() => expose(candidate), 160)
    return () => window.clearTimeout(timer)
  }, [candidate])
  return (
    <form
      className="pv-dial"
      id="pv-dial"
      aria-label="跳转到指定照片"
      onSubmit={(e) => {
        e.preventDefault()
        if (candidate) go(frame)
      }}
    >
      <div className="pv-proof" aria-live="polite" aria-atomic="true">
        <div>
          {candidate && proof === candidate && <Proof photo={candidate} src={candidate.thumb} alt="" />}
        </div>
        <div>
          {candidate ? (
            <>
              <strong>{candidate.title}</strong>
              <time dateTime={candidate.date}>{candidate.date.replaceAll('-', ' . ')}</time>
            </>
          ) : (
            <strong>请输入 1 至 {list.length} 的序号</strong>
          )}
        </div>
      </div>
      <div className="pv-dial-row">
        <button type="button" onClick={() => go(0)}>
          首张
        </button>
        <label>
          第
          <input
            ref={input}
            value={entry}
            onChange={(e) => change(e.target.value)}
            aria-label="照片序号"
            aria-invalid={!candidate}
            inputMode="numeric"
            enterKeyHint="go"
            autoComplete="off"
          />
          张
        </label>
        <button type="submit" aria-label="跳转" disabled={!candidate}>
          <ArrowRight />
        </button>
        <button type="button" onClick={() => go(list.length - 1)}>
          末张
        </button>
      </div>
    </form>
  )
}

// Keep the existing layer in view while a sharper image loads. Only zoom can
// request an original, and the separate, permissioned download URL stays a link.
function Exposure({
  photo,
  active,
  zoom,
  prefetch,
  onStatus,
  preparing,
}: {
  photo: Photo
  active: boolean
  zoom: Transform
  prefetch: boolean
  onStatus?: (state: FrameReadiness) => void
  preparing: boolean
}) {
  const { anonymous, srcSet, retry } = useExposure(photo)
  const full = photo.originalSrc || photo.src
  const [display, setDisplay] = useState<'waiting' | 'ready' | 'error'>('waiting')
  const [detail, setDetail] = useState<'waiting' | 'ready' | 'error'>('waiting')
  // A rotation can promote the responsive cover to the zoom source after
  // the viewer has already mounted. Keep its request mode on the new layer.
  const [detailOpaque, setDetailOpaque] = useState(false)
  const matchDetail = anonymous && full === photo.src && !detailOpaque
  const requestDetail = (zoom.k > 1 || detail === 'ready') && (full !== photo.src || !!srcSet)
  const status = requestDetail ? detail : display
  useLayoutEffect(() => {
    if (preparing && display === 'error') setDisplay('waiting')
  }, [preparing])
  useLayoutEffect(() => {
    onStatus?.({ photo, status: display })
  }, [onStatus, photo, display])

  function developed(image: HTMLImageElement, notify: () => void) {
    const finish = () => {
      if (image.isConnected && image.complete && image.naturalWidth) notify()
    }
    if (typeof image.decode === 'function') void image.decode().then(finish, finish)
    else finish()
  }

  return (
    <>
      <div style={{ transform: translate(zoom.x, zoom.y) + ' scale(' + zoom.k + ')' }}>
        <Proof
          photo={photo}
          src={photo.thumb}
          fetchPriority={active ? 'high' : 'low'}
          alt={
            typeof photo.metadata?.alt === 'string' && photo.metadata.alt ? photo.metadata.alt : photo.title
          }
          draggable="false"
        />
        {display !== 'error' && (active || prefetch || display === 'ready') && (
          <img
            alt=""
            draggable="false"
            fetchPriority={active ? 'high' : 'low'}
            decoding="async"
            crossOrigin={anonymous ? 'anonymous' : undefined}
            sizes={srcSet ? 'min(100vw, ' + (100 * photo.width) / photo.height + 'vh)' : undefined}
            srcSet={srcSet}
            src={photo.src}
            className={display === 'ready' ? 'pv-loaded' : undefined}
            onLoad={(e) => developed(e.currentTarget, () => setDisplay('ready'))}
            onError={() => (anonymous ? retry() : setDisplay('error'))}
          />
        )}
        {requestDetail && detail !== 'error' && (
          <img
            alt=""
            draggable="false"
            crossOrigin={matchDetail ? 'anonymous' : undefined}
            src={full}
            fetchPriority="high"
            decoding="async"
            className={detail === 'ready' ? 'pv-loaded' : undefined}
            onLoad={(e) => developed(e.currentTarget, () => setDetail('ready'))}
            onError={() => (matchDetail ? setDetailOpaque(true) : setDetail('error'))}
          />
        )}
      </div>
      {active && status === 'waiting' && (
        <span className="pv-loading" role="status">
          正在加载清晰画面
        </span>
      )}
      {active && status === 'error' && (
        <button
          type="button"
          className="pv-retry"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(event) => {
            // The retry button is about to unmount. Keep keyboard controls
            // on the open print instead of dropping focus onto the page.
            event.currentTarget.closest('dialog')?.focus({ preventScroll: true })
            if (display === 'error') setDisplay('waiting')
            if (detail === 'error') setDetail('waiting')
          }}
        >
          <RotateCcw /> 加载失败，重试
        </button>
      )}
    </>
  )
}

export default function Viewer({
  list,
  index,
  onIndex,
  onClose,
  onScreening,
  onDay,
  onPassage,
  autoplay,
  pickedAt,
  restoreSlide,
  fromTray,
  returning,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const information = useRef<HTMLElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const counter = useRef<HTMLButtonElement>(null)
  const spring = useRef<Animation | null>(null)
  const pending = useRef<Point | null>(null)
  const fingers = useRef(new Map<number, Point>())
  const gesture = useRef<Gesture | null>(null)
  const idle = useRef(0)
  const tap = useRef<{ time: number; at: Point; timer: number } | null>(null)
  const view = useRef<Transform>(original)
  const paint = useRef(0)
  const bounds = useRef({ width: 0, height: 0 })
  const { screen, toggleScreen } = useFullView()
  const fading = useRef(false)
  const dissolve = useRef<Animation | null>(null)
  const [zoom, setZoom] = useState(original)
  const [dragging, setDragging] = useState(false)
  const glass = useRef<Lens>(null)
  const holding = useRef(0)
  const [inspection, inspect] = useState<Inspection>()
  const [awake, setAwake] = useState(true)
  const [details, setDetails] = useState(false)
  const [dial, setDial] = useState(false)
  const [transition, retain] = useState<{ print: Photo; roll: Photo[] }>()
  // After a removal the old exposure can already be a neighbour of the
  // new print. Only keep an extra fading layer on the original roll.
  const previous = transition?.roll === list ? transition.print : undefined
  const photo = list[index]
  const projected = useRef(photo.id)
  useLayoutEffect(() => {
    projected.current = photo.id
  }, [photo.id])
  const selected = useSelection()
  const lit = selected.includes(photo.id)
  const selectable = tray.available(photo.id)
  const [message, report] = useState<{ add: boolean; count: number; id: string }>()
  const [reading, hold] = useState(false)
  useLayoutEffect(() => {
    if (!message || reading) return
    if (message.id !== photo.id) return report(undefined)
    const timeout = window.setTimeout(() => report(undefined), message.add ? 4000 : 2200)
    return () => window.clearTimeout(timeout)
  }, [message, photo.id, reading])
  function star() {
    const result = tray.toggle(photo.id)
    if (!result) return
    hold(false)
    // A selected-only roll advances as soon as a star is removed. Keep
    // the confirmation on that next print, but not on a later manual step.
    const id = fromTray && !result.add ? tray.read()[Math.min(index, result.count - 1)] : photo.id
    if (id) report({ ...result, id })
    wake()
  }
  const byline = photo.cloud ? photo.photographerLabel : photo.category === 'kids' ? photo.child : ''
  const subjects = photo.cloud
    ? photo.subjects?.map((person) => person.name).join('、')
    : photo.category === 'teacher'
      ? photo.child
      : ''
  const download = photo.cloud ? photo.downloadAllowed && photo.downloadSrc : photo.src
  const many = list.length > 1
  const long = list.length > 24
  const day = '#/dates/' + photo.date
  const wrap = (n: number) => (n + list.length) % list.length
  const projection = useProjection(
    photo,
    list[wrap(index + 1)],
    () => {
      fading.current = true
      onIndex(wrap(index + 1))
    },
    autoplay,
  )
  const { playing, stop } = projection
  useLayoutEffect(() => {
    if (fromTray && playing && !many) stop()
  }, [fromTray, playing, many, stop])
  const show = awake || details || dial || !!projection.notice
  const prefetch = projection.ready && canPrefetch()
  function togglePlayback() {
    if (!many) return
    if (playing) stop()
    else {
      clearTap()
      setDetails(false)
      if (view.current.k > 1) magnify(1)
      dialog.current?.focus({ preventScroll: true })
      projection.start()
    }
    wake()
  }
  function toggleInfo() {
    stop()
    setDetails(!details)
    wake()
  }
  function toggleDial() {
    stop()
    clearTap()
    setDetails(false)
    setDial(!dial)
    if (dial) counter.current?.focus({ preventScroll: true })
    wake()
  }

  const wake = useCallback(() => {
    setAwake(true)
    window.clearTimeout(idle.current)
    idle.current = window.setTimeout(() => setAwake(false), 3300)
  }, [])
  function clearTap() {
    window.clearTimeout(tap.current?.timer)
    tap.current = null
  }

  function closeGlass() {
    clearTimeout(holding.current)
    inspect(undefined)
    dialog.current?.focus({ preventScroll: true })
    wake()
  }
  function pinGlass() {
    if (fingers.current.size || view.current.k !== 1) return
    clearTap()
    stop()
    setDetails(false)
    const { width, height } = bounds.current
    inspect({
      x: width / 2,
      y: height / 2,
      touch: matchMedia('(pointer:coarse)').matches || width <= 680,
      pinned: true,
    })
  }
  useLayoutEffect(() => {
    const cancel = () => {
      clearTimeout(holding.current)
      inspect(undefined)
    }
    document.addEventListener('visibilitychange', cancel)
    window.addEventListener('blur', cancel)
    return () => {
      clearTimeout(holding.current)
      document.removeEventListener('visibilitychange', cancel)
      window.removeEventListener('blur', cancel)
    }
  }, [])

  // Pan limits follow the actual contained photo, excluding its letterbox space.
  function magnify(scale: number, start: Point = original, end = start, base = view.current) {
    stop()
    clearTimeout(holding.current)
    inspect(undefined)
    retain(undefined)
    dissolve.current?.cancel()
    const { width: w, height: h } = bounds.current
    const contain = Math.min(w / photo.width, h / photo.height)
    const k = Math.max(1, Math.min(8, scale))
    if (view.current.k < finderScale && k >= finderScale) wake()
    const axis = (a: 'x' | 'y', span: number, size: number) =>
      limit(end[a] - ((start[a] - base[a]) * k) / base.k, Math.max(0, (size * contain * k - span) / 2))
    const next = k === 1 ? original : { k, x: axis('x', w, photo.width), y: axis('y', h, photo.height) }
    view.current = next
    // A pinch produces two pointer streams. Render only the newest sample per frame.
    if (!paint.current)
      paint.current = requestAnimationFrame(() => {
        paint.current = 0
        setZoom(view.current)
      })
  }
  function move(x: number, y: number) {
    spring.current?.cancel()
    track.current!.style.transform = translate(x, y)
    if (y && !reducedMotion())
      dialog.current!.style.setProperty('--pv-lift', String(Math.min(1, Math.abs(y) / 110)))
    else dialog.current!.style.removeProperty('--pv-lift')
  }
  function settle({ x, y }: Point) {
    move(0, 0)
    if (reducedMotion() || !(x || y)) return
    spring.current = track.current!.animate(
      [{ transform: translate(x, y) }, { transform: translate(0, 0) }],
      { duration: 430, easing: 'cubic-bezier(.2,.74,.16,1)' },
    )
  }
  const select = useCallback(
    (n: number, dir = Math.sign(n - index), drag = 0) => {
      stop()
      dissolve.current?.cancel()
      if (n === index) {
        settle({ x: drag, y: 0 })
        return
      }
      const stride = track.current!.clientWidth + gap
      const side = n === wrap(index + dir) ? dir : n === wrap(index - dir) ? -dir : 0
      pending.current = { x: side * stride + drag, y: 0 }
      retain(
        !side && view.current.k === 1 && !reducedMotion() ? { print: list[index], roll: list } : undefined,
      )
      setZoom(original)
      onIndex(n)
    },
    [index, list, onIndex, stop],
  )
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
    const putBack = liftPrint(modal, photo.id, autoplay ? undefined : pickedAt)
    return () => {
      clearTap()
      window.clearTimeout(idle.current)
      const back = returning()
      putBack?.(back)
      // Don't request intermediate projections behind the enlarged print.
      // Reordering or removing a star changes the tray index, so use the
      // last visible identifier, and leave a removed slide out of the reel.
      if (back && restoreSlide && location.hash === '#/screening')
        tray.select(tray.read().indexOf(projected.current))
      page.style.overflow = overflow
      dissolve.current?.cancel()
      spring.current?.cancel()
      modal.close()
      if (back && fromTray && !restoreSlide)
        window.dispatchEvent(new CustomEvent('pick-return', { detail: projected.current }))
    }
  }, [])

  useLayoutEffect(() => {
    clearTap()
    clearTimeout(holding.current)
    inspect(undefined)
    if (!fading.current) wake()
    dissolve.current?.cancel()
    if (fading.current && !reducedMotion()) {
      // React has just moved the preceding, fully developed exposure into
      // the adjacent slot. Dissolve this same layer over the decoded one.
      const side = list.length === 2 ? 1 : -1
      const past = track.current!.querySelector<HTMLElement>('[data-slot="' + side + '"]')!
      const transform = translate(-side * (track.current!.clientWidth + gap), 0)
      dissolve.current = past.animate(
        [
          { transform, opacity: 1, zIndex: 1 },
          { transform, opacity: 0, zIndex: 1 },
        ],
        { duration: 1220, easing: 'cubic-bezier(.44,0,.27,1)' },
      )
    }
    fading.current = false
    fingers.current.clear()
    gesture.current = null
    setDragging(false)
    view.current = original
    setZoom(original)
    settle(pending.current ?? original)
    pending.current = null
    const stage = track.current!.parentElement!
    // Rotation and browser chrome both resize the stage. Keep the same point
    // of the photo centered, subject to the new letterbox limits.
    const fit = (width: number, height: number) => Math.min(width / photo.width, height / photo.height)
    // A landscape print on a phone can leave two generous strips of empty
    // space. Use them for the caption and arrows, without moving the photo
    // or changing the coordinate system used by pinch and double tap.
    const measure = (width: number, height: number) => {
      bounds.current = { width, height }
      const matte = (height - photo.height * fit(width, height)) / 2
      const room = width <= 680 && matte >= (long ? 185 : 155)
      dialog.current!.toggleAttribute('data-matte', room)
      dialog.current!.toggleAttribute('data-glass-room', room && matte >= (long ? 252 : 222))
      if (room) dialog.current!.style.setProperty('--pv-matte', matte + 'px')
    }
    measure(stage.clientWidth, stage.clientHeight)
    const observer = new ResizeObserver(() => {
      const { width, height } = bounds.current
      const w = stage.clientWidth,
        h = stage.clientHeight
      if (!w || !h || (width === w && height === h)) return
      clearTap()
      clearTimeout(holding.current)
      inspect((active) => (active?.pinned ? active : undefined))
      glass.current?.resize({ width: w, height: h })
      fingers.current.clear()
      gesture.current = null
      setDragging(false)
      move(0, 0)
      retain(undefined)
      dissolve.current?.cancel()
      measure(w, h)
      const { k, x, y } = view.current
      if (k > 1 && width && height) {
        const ratio = fit(w, h) / fit(width, height)
        magnify(k, original, original, { k, x: x * ratio, y: y * ratio })
      }
    })
    observer.observe(stage)
    const wheel = (e: WheelEvent) => {
      if (!e.deltaY) return
      e.preventDefault()
      if (glass.current) {
        glass.current.adjust(-Math.sign(e.deltaY) * (Math.abs(e.deltaY) > 32 ? 0.5 : 0.1))
        return
      }
      magnify(view.current.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0025)), point(e))
    }
    stage.addEventListener('wheel', wheel, { passive: false })
    return () => {
      observer.disconnect()
      cancelAnimationFrame(paint.current)
      paint.current = 0
      stage.removeEventListener('wheel', wheel)
    }
  }, [index, photo.id, photo.mediaKey, photo.src, photo.thumb, photo.width, photo.height, long])

  // Captions can wrap to many lines. Only shift the next arrow if the
  // open information panel would actually cover its hit area.
  useLayoutEffect(() => {
    const panel = information.current
    const modal = dialog.current!
    if (!panel || !many) return
    const arrange = () => modal.toggleAttribute('data-crowded', panel.offsetTop < modal.clientHeight / 2 + 36)
    const observer = new ResizeObserver(arrange)
    observer.observe(panel)
    observer.observe(modal)
    arrange()
    return () => {
      observer.disconnect()
      modal.removeAttribute('data-crowded')
    }
  }, [details, many, photo.id])

  // A distant frame is outside the three-print window. Keep the previous
  // React layer (no copied pixels or second request) until a new image decodes.
  useLayoutEffect(() => {
    if (!previous) {
      if (transition) retain(undefined)
      return
    }
    const past = track.current!.querySelector<HTMLElement>('[data-slot="past"]')!
    const incoming = track.current!.querySelectorAll<HTMLImageElement>('[data-slot="0"] > div img')
    const quiet = matchMedia('(prefers-reduced-motion: reduce)')
    let active = true
    let fade: Animation | undefined
    const finish = () => {
      if (active) retain(undefined)
    }
    const expose = () => {
      if (!active || fade) return
      if (quiet.matches || document.hidden) return finish()
      fade = past.animate(
        [
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(1.025)' },
        ],
        { duration: 480, easing: 'cubic-bezier(.32,0,.19,1)', fill: 'forwards' },
      )
      fade.onfinish = finish
    }
    const timer = window.setTimeout(expose, 950)
    void Promise.any(Array.from(incoming, (img) => img.decode?.())).then(expose, expose)
    quiet.addEventListener('change', finish)
    document.addEventListener('visibilitychange', finish)
    return () => {
      active = false
      fade?.cancel()
      window.clearTimeout(timer)
      quiet.removeEventListener('change', finish)
      document.removeEventListener('visibilitychange', finish)
    }
  }, [transition, previous, photo.id])

  function point(e: { clientX: number; clientY: number }) {
    return { x: e.clientX - bounds.current.width / 2, y: e.clientY - bounds.current.height / 2 }
  }
  function down(e: PointerEvent) {
    const pointers = fingers.current
    if (e.button !== 0 || pointers.size >= 2) return
    retain(undefined)
    dissolve.current?.cancel()
    if (playing) {
      stop()
      wake()
    }
    window.clearTimeout(tap.current?.timer)
    pointers.set(e.pointerId, point(e))
    const stage = track.current!.parentElement!
    for (const id of pointers.keys()) stage.setPointerCapture(id)
    const [a, b] = pointers.values()
    clearTimeout(holding.current)
    if (b) {
      inspect(undefined)
      move(0, 0)
      clearTap()
      setDragging(true)
    }
    gesture.current = {
      kind: b ? 'pinch' : 'tap',
      start: b ? between(a, b) : a,
      initial: view.current,
      distance: b ? Math.max(1, distance(a, b)) : 0,
      time: e.timeStamp,
    }
    if (b || details || dial || view.current.k !== 1) return
    const touch = e.pointerType !== 'mouse'
    const position = { x: e.clientX, y: e.clientY }
    if (inspection?.pinned) {
      gesture.current.kind = 'lens'
      glass.current?.follow(position, touch)
      return
    }
    const sheet = paper(bounds.current, photo)
    if (Math.abs(a.x) > sheet.width / 2 || Math.abs(a.y) > sheet.height / 2) return
    const press = gesture.current
    holding.current = window.setTimeout(() => {
      if (gesture.current !== press || press.kind !== 'tap' || document.hidden) return
      clearTap()
      press.kind = 'lens'
      inspect({ ...position, touch, pinned: false })
    }, 390)
  }
  // A zoomed photo fills the space below the arrows. Let a single finger
  // click normally. Only a second contact hands both touches to the stage.
  function releaseArrow(e: PointerEvent) {
    if (!gesture.current) fingers.current.delete(e.pointerId)
  }
  const arrowTouch = {
    style: { touchAction: zoom.k > 1 ? 'none' : undefined },
    onPointerDown(e: PointerEvent) {
      if (e.pointerType !== 'touch' || view.current.k <= 1 || e.button !== 0) return
      if (fingers.current.size) down(e)
      else fingers.current.set(e.pointerId, point(e))
    },
    onPointerMove(e: PointerEvent) {
      if (!gesture.current && fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, point(e))
    },
    onPointerUp: releaseArrow,
    onPointerCancel: releaseArrow,
    onLostPointerCapture: releaseArrow,
  }
  function drag(e: PointerEvent) {
    const g = gesture.current
    const pointers = fingers.current
    if (!g || !pointers.has(e.pointerId)) return
    pointers.set(e.pointerId, point(e))
    if (g.kind === 'lens') {
      glass.current?.follow({ x: e.clientX, y: e.clientY }, e.pointerType !== 'mouse')
      return
    }
    const [a, b] = pointers.values()
    const x = a.x - g.start.x,
      y = a.y - g.start.y
    if (g.kind === 'tap') {
      if (Math.hypot(x, y) < 7) return
      g.kind = g.initial.k > 1 ? 'pan' : Math.abs(x) > Math.abs(y) ? 'horizontal' : 'vertical'
      clearTap()
      setDragging(true)
    }
    if (g.kind === 'pinch')
      magnify((g.initial.k * distance(a, b)) / g.distance, g.start, between(a, b), g.initial)
    if (g.kind === 'pan') magnify(g.initial.k, g.start, a, g.initial)
    if (g.kind === 'horizontal') move(many ? x : x * 0.18, 0)
    if (g.kind === 'vertical') move(0, y * 0.7)
  }
  function release(e: PointerEvent) {
    const g = gesture.current
    const last = fingers.current.get(e.pointerId)
    if (!g || !last) return
    clearTimeout(holding.current)
    fingers.current.delete(e.pointerId)
    const [other] = fingers.current.values()
    if (other) {
      gesture.current = { ...g, kind: 'pan', start: other, initial: view.current }
      return
    }
    gesture.current = null
    setDragging(false)
    const end = e.type === 'pointerup' ? point(e) : last
    const x = end.x - g.start.x,
      y = end.y - g.start.y
    const elapsed = e.timeStamp - g.time
    const released = e.type === 'pointerup'
    if (g.kind === 'lens') {
      if (!released || !inspection?.pinned) {
        inspect(undefined)
        wake()
      }
      return
    }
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
    clearTimeout(holding.current)
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (dial) {
      if (e.key === 'Escape') {
        e.preventDefault()
        toggleDial()
      }
      return
    }
    if (inspection) {
      const step = e.shiftKey ? 0.13 : 0.035
      if (e.key === 'Escape' || e.key.toLowerCase() === 'l') {
        if (!e.repeat) closeGlass()
      } else if (e.target instanceof HTMLInputElement) return
      else if (e.key === '+' || e.key === '=') glass.current?.adjust(0.5)
      else if (e.key === '-') glass.current?.adjust(-0.5)
      else if (e.key === 'ArrowLeft') glass.current?.nudge(-step, 0)
      else if (e.key === 'ArrowRight') glass.current?.nudge(step, 0)
      else if (e.key === 'ArrowUp') glass.current?.nudge(0, -step)
      else if (e.key === 'ArrowDown') glass.current?.nudge(0, step)
      else return
      e.preventDefault()
      return
    }
    if (e.target instanceof HTMLInputElement && e.key !== 'Escape') return
    switch (e.key) {
      case 'L':
      case 'l':
        if (!e.repeat) pinGlass()
        break
      case ' ':
        if (e.target instanceof HTMLElement && e.target.closest('button,a')) return
        if (!e.repeat) togglePlayback()
        break
      case 's':
        if (!e.repeat && selectable) star()
        break
      case 'f':
        if (!e.repeat && document.fullscreenEnabled) void toggleScreen()
        break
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
        magnify(view.current.k * 1.6)
        break
      case '-':
        magnify(view.current.k / 1.6)
        break
      case '0':
        magnify(1)
        break
      case 'i':
        toggleInfo()
        break
      case 'g':
        if (long && !e.repeat) toggleDial()
        break
      case 'Escape':
        if (details) setDetails(false)
        else if (view.current.k > 1) magnify(1)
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
      data-print-id={photo.id}
      className="pv"
      aria-label="查看照片"
      data-show={show}
      data-playing={playing}
      data-long={long}
      onKeyDown={keys}
      onCancel={(e) => {
        e.preventDefault()
        if (inspection) closeGlass()
        else if (dial) toggleDial()
        else if (details) setDetails(false)
        else if (view.current.k > 1) magnify(1)
        else onClose()
      }}
      onPointerDownCapture={(e) => {
        if (dial && !(e.target as Element).closest('.pv-dial, .pv-counter')) setDial(false)
        // WebKit can hit the bare dialog for a frame after the loupe is
        // removed. Hand that first contact to the same stage as the drag.
        // Never capture a click targeting a control or a panel.
        if (e.target === e.currentTarget) down(e)
      }}
      onFocusCapture={(e) => {
        if (dial && !e.target.closest('.pv-dial, .pv-counter')) setDial(false)
        wake()
      }}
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
        onLostPointerCapture={release}
      >
        <div className="pv-track" ref={track}>
          {(previous ? [0, -1, 1, null] : many ? [0, -1, 1] : [0]).map((slot) => {
            const item = slot === null ? previous! : list[wrap(index + slot)]
            return (
              <div
                className="pv-slide"
                aria-hidden={slot !== 0}
                data-slot={slot ?? 'past'}
                key={list.length === 2 && slot === -1 ? item.id + '/copy' : item.id}
                style={{ left: slot === null ? 0 : 'calc(' + slot * 100 + '% + ' + slot * gap + 'px)' }}
              >
                <Proof
                  photo={item}
                  className="pv-spill"
                  src={item.thumb}
                  fetchPriority={slot === 0 ? 'high' : 'low'}
                  alt=""
                  draggable={false}
                  aria-hidden
                />
                <Exposure
                  photo={item}
                  active={slot === 0}
                  zoom={slot === 0 ? zoom : original}
                  prefetch={slot !== null && (prefetch || (slot === 1 && playing && projection.ready))}
                  preparing={playing && slot !== null && slot >= 0}
                  onStatus={slot === 0 ? projection.monitor : slot === 1 ? projection.queue : undefined}
                />
              </div>
            )
          })}
        </div>
      </div>
      {(projection.notice || message) && (
        <p role="status" className={'pv-notice' + (projection.notice ? '' : ' pv-mark')}>
          {projection.notice ||
            (message && (
              <>
                <Star lit={message.add} />
                {message.add ? (
                  <span>
                    已选 {message.count} 张<small>刷新后清空</small>
                  </span>
                ) : fromTray ? (
                  '已移出，剩 ' + message.count + ' 张'
                ) : (
                  '已从放映室移出'
                )}
                {message.add && onScreening && (
                  <button
                    className="pv-visit"
                    aria-label="进入放映室"
                    onFocus={() => hold(true)}
                    onBlur={() => hold(false)}
                    onClick={() =>
                      onScreening(
                        location.hash === day
                          ? daySelection(photo, history.state?.dayCategory, !!history.state?.dayCompact)
                          : undefined,
                      )
                    }
                  >
                    去放映 <ArrowUpRight aria-hidden />
                  </button>
                )}
              </>
            ))}
        </p>
      )}
      <div
        className="pv-controls"
        inert={!!inspection}
        data-still={(!details && !dial && zoom.k === 1) || undefined}
        onClick={wake}
      >
        <div className="pv-bar">
          <div className="pv-heading" aria-live={playing ? 'off' : 'polite'} aria-atomic="true">
            {long ? (
              <button
                ref={counter}
                type="button"
                className="pv-counter"
                aria-label={`按序号跳转，${number(index + 1)} / ${number(list.length)}`}
                aria-expanded={dial}
                aria-controls={dial ? 'pv-dial' : undefined}
                title="按序号跳转（G）"
                aria-keyshortcuts="G"
                onClick={toggleDial}
              >
                <span>
                  <b>{number(index + 1)}</b> <i>/</i> {number(list.length)}
                </span>
                <ChevronDown aria-hidden />
              </button>
            ) : (
              <span>
                <b>{number(index + 1)}</b> <i>/</i> {number(list.length)}
              </span>
            )}
            <div key={photo.id}>
              <strong>{photo.title}</strong>
              {!photo.title.includes(photo.date) && (
                <time dateTime={photo.date}>{photo.date.replaceAll('-', '.')}</time>
              )}
            </div>
          </div>
          {many && zoom.k === 1 && (
            <PlayButton projection={projection} toggle={togglePlayback} id={photo.id} />
          )}
          {zoom.k > 1 && (
            <button aria-label="恢复原幅" title="恢复原幅" onClick={() => magnify(1)} className="pv-reset">
              {Number(zoom.k.toFixed(1))}×
            </button>
          )}
          {selectable && (
            <button
              className="pv-star"
              aria-label={lit ? '从放映室移出' : '加入放映室'}
              aria-pressed={lit}
              aria-keyshortcuts="S"
              onClick={star}
              title={(lit ? '从放映室移出' : '加入放映室') + '（S）'}
            >
              <Star lit={lit} />
              {message?.add && message.id === photo.id && lit && (
                <span className="pv-glimmer" aria-hidden>
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
              )}
            </button>
          )}
          <button
            className="pv-minus"
            aria-label="缩小"
            title="缩小（−）"
            disabled={zoom.k === 1}
            onClick={() => magnify(zoom.k / 1.6)}
          >
            <ZoomOut />
          </button>
          <button
            aria-label="放大"
            title="放大（＋）"
            disabled={zoom.k === 8}
            onClick={() => magnify(zoom.k * 1.6)}
          >
            <ZoomIn />
          </button>
          <button
            aria-label="照片信息"
            title="照片信息（I）"
            aria-keyshortcuts="I"
            aria-expanded={details}
            onClick={toggleInfo}
          >
            <Info />
          </button>
          {document.fullscreenEnabled && (
            <button
              className="pv-expand"
              aria-label={screen ? '退出全屏' : '全屏观看'}
              title={(screen ? '退出全屏' : '全屏观看') + '（F）'}
              aria-keyshortcuts="F"
              onClick={() => void toggleScreen()}
            >
              {screen ? <Minimize /> : <Maximize />}
            </button>
          )}
          <button aria-label="关闭" title="关闭（Esc）" onClick={onClose}>
            <X />
          </button>
        </div>
        {!playing && zoom.k === 1 && !dial && !details && (
          <button
            type="button"
            className="optics-key"
            onClick={pinGlass}
            aria-keyshortcuts="L"
            title="近看细节（L）"
          >
            <ScanSearch size={16} strokeWidth={1.4} /> 近看细节
          </button>
        )}
        {photo.caption && (
          <p className="pv-caption" key={photo.id}>
            {photo.caption}
          </p>
        )}
        {zoom.k >= finderScale && !details && !dial && !message && !projection.notice && (
          <Viewfinder
            photo={photo}
            stage={bounds.current}
            track={track}
            zoom={zoom}
            wake={() => {
              clearTap()
              wake()
            }}
            move={(at) => magnify(view.current.k, original, at, original)}
          />
        )}
        {dial && (
          <FrameNumber
            list={list}
            index={index}
            go={(n) => {
              setDial(false)
              dialog.current?.focus({ preventScroll: true })
              select(n)
              wake()
            }}
          />
        )}
        {many && (
          <>
            <button
              {...arrowTouch}
              className="pv-prev"
              aria-label="上一张"
              title="上一张（←）"
              aria-keyshortcuts="ArrowLeft"
              onClick={() => step(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              {...arrowTouch}
              className="pv-next"
              aria-label="下一张"
              title="下一张（→）"
              aria-keyshortcuts="ArrowRight"
              onClick={() => step(1)}
            >
              <ChevronRight />
            </button>
            <Film list={list} index={index} select={select} pause={stop} wake={wake} playing={playing} />
          </>
        )}
      </div>
      {details && (
        <aside ref={information} className="pv-info" key={photo.id} aria-label="作品详情">
          <div className="pv-credit">
            <p className="pv-source">
              {photo.category === 'teacher' ? '我的镜头' : '小小摄影师'}
              {byline && '　/　' + byline}
            </p>
            {onPassage && selectable && (
              <a
                className="pv-follow"
                href={'#/' + photo.category + '/passage'}
                onClick={(e) => {
                  if (e.button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
                  e.preventDefault()
                  onPassage(photo)
                }}
              >
                从这里穿行 <ArrowUpRight aria-hidden />
              </a>
            )}
          </div>
          <h2>{photo.title}</h2>
          <div className="pv-date">
            <time dateTime={photo.date}>{photo.date.replaceAll('-', ' . ')}</time>
            {onDay && selectable && (
              <a
                href={day}
                onClick={(e) => {
                  if (e.button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
                  e.preventDefault()
                  if (location.hash !== day) return onDay(photo)
                  // The original day sheet is still mounted. Wait for its scroll lock to
                  // be released before locating the print, in the current filter.
                  const id = photo.id
                  window.addEventListener(
                    'popstate',
                    () =>
                      requestAnimationFrame(() => {
                        if (location.hash === day && !history.state?.light) {
                          window.dispatchEvent(new CustomEvent('day-locate', { detail: id }))
                        }
                      }),
                    { once: true },
                  )
                  onClose()
                }}
              >
                {location.hash === day ? '回到这一天' : '看这一天'} <ArrowUpRight aria-hidden />
              </a>
            )}
          </div>
          {photo.caption && <p>{photo.caption}</p>}
          {photo.creator && <p>作品创作　{photo.creator.name}</p>}
          {subjects && <p>出镜　{subjects}</p>}
          {!download && (
            <small className="pv-print-size">
              {photo.width} × {photo.height}
            </small>
          )}
          {download && (
            <a href={download} target="_blank" rel="noopener noreferrer">
              {photo.cloud ? '下载照片' : '查看原图'}　{photo.width} × {photo.height}{' '}
              <ExternalLink size={14} />
            </a>
          )}
          {zoom.k === 1 && (
            <div>
              <button
                className="optics-open"
                type="button"
                onClick={pinGlass}
                aria-keyshortcuts="L"
                title="近看细节（L）"
              >
                <ScanSearch size={17} strokeWidth={1.4} />
                近看细节 <small>也可长按照片</small>
              </button>
            </div>
          )}
        </aside>
      )}
      {inspection && <Loupe lens={glass} track={track} start={inspection} close={closeGlass} />}
    </dialog>
  )
}
