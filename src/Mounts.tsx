import { Proof } from './Proof'
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { GripVertical } from 'lucide-react'
import { clamp, quiet } from './useTrack'
import { sceneStyle } from './scene'
import type { Photo } from './types'
import { tray } from './selection'
import { ordinal } from './ExhibitTools'

type Hand = { at: number; id: number; x: number; y: number; left: number; top: number }
type Drag = { x: number; y: number; from: number; to: number }
type Props = { photos: Photo[]; index: number; sorting: boolean; choose: (index: number) => void }

// The same slide mounts can be advanced in a single row or rearranged on
// the illuminated sorting surface. Only the visible part of the tray exists.
export function Mounts({ photos, index, sorting, choose }: Props) {
  const track = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [offset, scroll] = useState(0)
  const hand = useRef<Hand | null>(null)
  const [drag, pull] = useState<Drag>()
  const consumed = useRef(false)
  const selectedByKey = useRef(false)
  const shifting = useRef(0)
  const atHand = useRef<Drag | undefined>(undefined)
  const count = photos.length
  useLayoutEffect(() => {
    const el = track.current!
    function measure() {
      const w = el.clientWidth,
        h = el.clientHeight
      setSize((prev) => (w === prev.w && h === prev.h ? prev : { w, h }))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [])
  const { w, h } = size
  const target = sorting ? (w < 600 ? 116 : 176) : clamp(h * 0.84, 67, 142)
  const cols = sorting ? Math.max(1, Math.floor(w / target)) : count
  const pitch = sorting ? Math.max(1, w / cols) : target
  const rows = Math.ceil(count / cols)
  const side = pitch * (sorting ? 0.87 : 0.9)
  const total = sorting ? pitch * rows : pitch * count
  const dimension = sorting ? h : w
  const gap = Math.max(0, (w - pitch * Math.min(count, cols)) / 2)
  const origin = (i: number) => ({
    x: gap + (i % cols) * pitch + (pitch - side) * 0.5,
    y: sorting ? (Math.floor(i / cols) + 0.5) * pitch - side * 0.5 : (h - side) * 0.5,
  })
  const begin = Math.max(0, Math.floor(offset / pitch) - 2) * (sorting ? cols : 1)
  const end = Math.min(count, (Math.ceil((offset + dimension) / pitch) + 2) * (sorting ? cols : 1))
  // Keep the focused button and the captured pointer mounted even when
  // a long tray is scrolled past them.
  const mounted = Array.from({ length: Math.max(0, end - begin) }, (_, n) => begin + n)
  if (!mounted.includes(index)) mounted.push(index)
  if (drag && !mounted.includes(drag.from)) mounted.push(drag.from)
  useLayoutEffect(() => {
    if (hand.current) {
      hand.current = null
      atHand.current = undefined
      pull(undefined)
    }
    return () => cancelAnimationFrame(shifting.current)
  }, [sorting, w, h, photos])
  useLayoutEffect(() => {
    const el = track.current!
    if (!w || !h) return
    const { x, y } = origin(index)
    const start = sorting ? y : x
    const now = sorting ? el.scrollTop : el.scrollLeft
    if (!sorting || start < now || start + side > now + h) {
      const pos = Math.max(0, start - (dimension - side) / 2)
      el.scrollTo({
        left: sorting ? 0 : pos,
        top: sorting ? pos : 0,
        behavior: quiet() || Math.abs(pos - now) > w * 1.4 ? 'instant' : 'smooth',
      })
    }
    scroll(sorting ? el.scrollTop : el.scrollLeft)
    if (selectedByKey.current) {
      el.querySelector<HTMLButtonElement>('[aria-current]')?.focus({ preventScroll: true })
      selectedByKey.current = false
    }
  }, [index, w, h, sorting, count])
  const down = (e: PointerEvent<HTMLButtonElement>, at: number) => {
    consumed.current = false
    selectedByKey.current = false
    if (!sorting || e.button || !e.isPrimary || count < 2) return
    if (e.pointerType === 'touch' && !(e.target as Element).closest('.slide-grip')) return
    const el = track.current!
    hand.current = { at, id: e.pointerId, x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function trackHand(start: Hand, clientX: number, clientY: number) {
    const el = track.current!
    const x = clientX - start.x + el.scrollLeft - start.left,
      y = clientY - start.y + el.scrollTop - start.top
    if (!consumed.current && Math.hypot(x, y) < 5) return
    consumed.current = true
    const anchor = origin(start.at)
    const i = clamp(Math.floor((anchor.x + x + side * 0.5 - gap) / pitch), 0, cols - 1)
    const j = clamp(Math.floor((anchor.y + y + side * 0.5) / pitch), 0, rows - 1)
    const next = { x, y, from: start.at, to: Math.min(count - 1, i + cols * j) }
    atHand.current = next
    pull(next)
  }
  function move(e: PointerEvent) {
    const start = hand.current
    if (!start || e.pointerId !== start.id) return
    const { clientX, clientY } = e
    cancelAnimationFrame(shifting.current)
    trackHand(start, clientX, clientY)
    if (!consumed.current || total <= h) return
    const el = track.current!
    const box = el.getBoundingClientRect()
    const edge = Math.min(h * 0.17, 56)
    const v = clamp(
      Math.max(0, clientY - box.bottom + edge) - Math.max(0, box.top + edge - clientY),
      -edge,
      edge,
    )
    if (!v) return
    let stamp = performance.now()
    function advance(now: number) {
      if (!start || hand.current !== start) return
      const prev = el.scrollTop
      const shift = Math.min(36, Math.max(6, now - stamp)) * (v / edge) * 0.78
      stamp = now
      el.scrollTop += Math.sign(shift) * Math.max(1, Math.abs(shift))
      if (el.scrollTop === prev) return
      trackHand(start, clientX, clientY)
      shifting.current = requestAnimationFrame(advance)
    }
    shifting.current = requestAnimationFrame(advance)
  }
  function release(e: PointerEvent, cancel: boolean) {
    if (hand.current?.id !== e.pointerId) return
    cancelAnimationFrame(shifting.current)
    const drop = atHand.current
    hand.current = null
    atHand.current = undefined
    if (drop && !cancel && photos[drop.from]) {
      tray.move(photos[drop.from].id, drop.to)
      choose(drop.to)
    }
    pull(undefined)
  }
  return (
    <div
      className="slide-tray"
      ref={track}
      data-sort={sorting}
      role="group"
      aria-label={sorting ? '调整放映顺序' : '放映顺序'}
      onScroll={(e) => scroll(sorting ? e.currentTarget.scrollTop : e.currentTarget.scrollLeft)}
      onPointerMove={move}
      onPointerUp={(e) => release(e, false)}
      onPointerCancel={(e) => release(e, true)}
      onLostPointerCapture={(e) => release(e, true)}
      onKeyDown={(e) => {
        if (e.altKey || e.metaKey || e.ctrlKey) return
        selectedByKey.current = ['Home', 'End', 'ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(
          e.key,
        )
        if (!sorting || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
        e.preventDefault()
        const to = clamp(index + (e.key === 'ArrowUp' ? -cols : cols), 0, count - 1)
        if (e.shiftKey) tray.move(photos[index].id, to)
        choose(to)
      }}
    >
      <div className="slide-places" style={sorting ? { height: total } : { width: Math.max(w, total) }}>
        {w > 0 &&
          mounted.map((i) => {
            const p = photos[i]
            if (!p) return null
            const lifted = drag?.from === i
            let place = i
            if (drag) {
              if (i > drag.from && i <= drag.to) place--
              if (i < drag.from && i >= drag.to) place++
            }
            const { x, y } = origin(place)
            return (
              <button
                key={p.id}
                type="button"
                data-slide={i}
                aria-label={ordinal(i + 1) + '　' + p.date.replaceAll('-', '.') + '，' + p.title}
                aria-current={index === i || undefined}
                tabIndex={index === i ? 0 : -1}
                className={'card-mount' + (lifted ? ' lifted' : '')}
                style={sceneStyle({
                  '--x': x + (lifted ? drag.x : 0) + 'px',
                  '--y': y + (lifted ? drag.y : 0) + 'px',
                  '--size': side + 'px',
                  '--tilt': (((i * 11) % 5) - 2) * 0.49 + 'deg',
                })}
                onPointerDown={(e) => down(e, i)}
                onClick={(e) => {
                  if (!consumed.current || !e.detail) choose(i)
                }}
              >
                <span className="slide-face" aria-hidden>
                  <Proof
                    photo={p}
                    src={p.thumb}
                    alt=""
                    draggable={false}
                    style={{ aspectRatio: p.width / p.height }}
                  />
                  <i>{ordinal(i + 1)}</i>{' '}
                  <span className="mount-date">
                    <span>{p.date.slice(0, 4)}.</span>
                    {p.date.slice(5).replace('-', '.')}
                  </span>
                  {sorting && (
                    <span className="slide-grip">
                      <GripVertical size={15} />
                    </span>
                  )}
                </span>
              </button>
            )
          })}
      </div>
    </div>
  )
}
