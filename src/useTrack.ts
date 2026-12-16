import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react'

export const mod = (n: number, count: number) => ((n % count) + count) % count
export const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))
export const quiet = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export const interrupted = () =>
  document.hidden || !!document.querySelector('dialog[open], .top.expanded, .viewer-wait')

type Hand = { id: number; x: number; y: number; origin: number; t: number; dragged: boolean }
type Options = {
  count: number
  initial: number
  // Distance in CSS pixels for one advance, measured on pointer down.
  distance: () => number
  remember: (index: number) => void
  loop?: boolean
  onManual?: () => void
  duration?: number
  wheel?: boolean
  vertical?: boolean
  keyboard?: boolean
}

// A small moving window of actual DOM photographs. Positions can run past
// either end, so the wrap from last to first is one continuous movement.
export function useTrack({
  count,
  initial,
  distance,
  remember,
  loop = true,
  onManual,
  duration = 840,
  wheel = true,
  vertical = false,
  keyboard = true,
}: Options) {
  const fit = (value: number) => (loop ? value : clamp(value, 0, count - 1))
  const [target, setTarget] = useState(initial)
  const [position, setPosition] = useState(initial)
  const cursor = useRef(initial)
  const slide = useRef(initial)
  const animation = useRef(0)
  const hand = useRef<Hand | null>(null)
  const moved = useRef(false)
  const wheelAt = useRef(-Infinity)
  const [dragging, setDragging] = useState(false)
  const latest = useRef({ jump, step })
  function paint(value: number) {
    cursor.current = value
    setPosition(value)
  }
  function jump(value: number, auto = false) {
    if (!count || interrupted()) return
    if (!auto) onManual?.()
    const to = fit(Math.round(value))
    const previous = slide.current
    slide.current = to
    setTarget(to)
    if (previous !== to) remember(mod(to, count))
    cancelAnimationFrame(animation.current)
    const delta = to - cursor.current
    if (!duration || quiet() || Math.abs(delta) < 0.001) return paint(to)
    // Distant scrubs never materialise every intermediate image.
    const from = Math.abs(delta) > 3 ? to - Math.sign(delta) * 0.86 : cursor.current
    const ms = duration * clamp(Math.sqrt(Math.abs(to - from)), 0.54, 1.32)
    const start = performance.now()
    paint(from)
    const frame = (now: number) => {
      const t = clamp((now - start) / ms, 0, 1)
      const ease = 1 - (1 - t) ** 4 * (1 + 3 * t)
      paint(from + (to - from) * ease)
      if (t < 1) animation.current = requestAnimationFrame(frame)
    }
    animation.current = requestAnimationFrame(frame)
  }
  function step(by: number, auto = false) {
    if (count > 1 && (!auto || !hand.current)) jump(slide.current + by, auto)
  }
  useLayoutEffect(() => {
    latest.current = { jump, step }
  })
  // A public update may remove frames in the middle of a drag. The next
  // position must be a whole valid frame, even if the old animation stopped.
  useLayoutEffect(() => {
    cancelAnimationFrame(animation.current)
    hand.current = null
    setDragging(false)
    const next = count ? (loop ? mod(initial, count) : fit(initial)) : 0
    slide.current = next
    setTarget(next)
    paint(next)
    return () => cancelAnimationFrame(animation.current)
  }, [count])
  // Date selectors can contain hundreds of choices. A stable command lets
  // them stay completely still while the continuous position is changing.
  const go = useCallback((n: number, auto = false) => latest.current.jump(n, auto), [])
  const advance = useCallback((n: number, auto = false) => latest.current.step(n, auto), [])
  useEffect(() => {
    if (!keyboard) return
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        interrupted() ||
        (e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable=true]'))
      )
        return
      if (
        e.target instanceof HTMLElement &&
        e.target.closest('.hand-note') &&
        !['ArrowRight', 'ArrowLeft'].includes(e.key)
      )
        return
      if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
        e.preventDefault()
        const ref =
          e.target instanceof Element && e.target.matches('[aria-current]')
            ? e.target.closest('[role=region]')
            : null
        if (ref)
          requestAnimationFrame(() =>
            ref.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true }),
          )
        if (e.key === 'Home' || e.key === 'End') latest.current.jump(e.key === 'Home' ? 0 : count - 1)
        else latest.current.step(e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [count, keyboard])
  function travel(start: Hand, e: PointerEvent) {
    const x = start.x - e.clientX,
      y = start.y - e.clientY
    return vertical ? [y, x] : [x, y]
  }
  function cancel(e: PointerEvent) {
    if (e.pointerId !== hand.current?.id) return
    hand.current = null
    setDragging(false)
    if (interrupted()) paint(slide.current)
    else jump(slide.current, true)
  }
  const gestures = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (!e.isPrimary || e.button !== 0 || !count || interrupted()) return
      moved.current = false
      if (e.pointerType === 'mouse' && (e.target as HTMLElement).closest('.hand-note')) return
      hand.current = {
        x: e.clientX,
        y: e.clientY,
        id: e.pointerId,
        origin: cursor.current,
        t: performance.now(),
        dragged: false,
      }
      const item = (e.target as HTMLElement).closest('button,a') ?? e.currentTarget
      item.setPointerCapture(e.pointerId)
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const start = hand.current
      if (!start || start.id !== e.pointerId || count < 2) return
      const [dx, dy] = travel(start, e)
      if (!start.dragged) {
        if (Math.hypot(dx, dy) < 6) return
        moved.current = true
        if (Math.abs(dx) < Math.abs(dy) * 1.1) return
        start.dragged = true
        onManual?.()
        cancelAnimationFrame(animation.current)
        e.currentTarget.setPointerCapture(start.id)
        setDragging(true)
      }
      if (duration && !quiet()) paint(fit(start.origin + dx / Math.max(distance(), 1)))
    },
    onPointerUp(e: PointerEvent) {
      const start = hand.current
      if (!start || e.pointerId !== start.id) return
      hand.current = null
      setDragging(false)
      const [dx, dy] = travel(start, e)
      if (!start.dragged && Math.abs(dx) < Math.max(20, Math.abs(dy))) return
      moved.current = true
      const drag = dx / Math.max(1, distance())
      const fast = Math.abs(dx) > 22 && performance.now() - start.t < 330
      const amount =
        Math.abs(drag) > 0.15 || fast ? Math.sign(drag) * Math.max(1, Math.round(Math.abs(drag))) : 0
      jump(Math.round(start.origin) + amount)
    },
    onPointerCancel: cancel,
    onClickCapture(e: MouseEvent) {
      if (moved.current && e.detail) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
    onWheel(e: WheelEvent) {
      if (!wheel || e.ctrlKey || e.metaKey || interrupted()) return
      const amount = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
      if (Math.abs(amount) < 7 || performance.now() - wheelAt.current < 540) return
      wheelAt.current = performance.now()
      step(Math.sign(amount))
    },
  }
  return { index: mod(target, count), target, position, dragging, jump: go, step: advance, gestures }
}
