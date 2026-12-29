import { useLayoutEffect, useRef, type MouseEvent, type PointerEvent } from 'react'
import { interrupted, mod, useTrack } from './useTrack'

type Press = {
  down: PointerEvent<HTMLElement>
  axis?: 'x' | 'y'
  stride: number
  time: number
}

// The photographs still travel along the same curve. Project a single,
// locked gesture onto the track, independently of the curve's orientation.
export function usePassageTrack(count: number, vertical: boolean, onManual: () => void) {
  const press = useRef<Press | null>(null)
  const moved = useRef(false)
  const track = useTrack({
    count,
    initial: mod(history.state?.position || 0, count),
    distance: () => press.current?.stride ?? 1,
    duration: 960,
    onManual,
    remember: (position) => history.replaceState({ ...history.state, position }, ''),
  })
  const { gestures, step } = track
  useLayoutEffect(() => {
    press.current = null
  }, [count])

  function cancel() {
    if (!press.current) return
    moved.current = true
    gestures.onPointerCancel(press.current.down)
    press.current = null
  }
  function travel(start: Press, e: PointerEvent<HTMLElement>) {
    const x = start.down.clientX - e.clientX
    const y = start.down.clientY - e.clientY
    if (!start.axis && Math.hypot(x, y) >= 6) {
      moved.current = true
      if (Math.abs(x) > Math.abs(y) * 1.1) start.axis = 'x'
      else if (Math.abs(y) > Math.abs(x) * 1.1) start.axis = 'y'
      else return 0
      const { clientWidth: w, clientHeight: h } = e.currentTarget
      start.stride = start.axis === 'x' ? w * (vertical ? 0.55 : 0.33) : h * (vertical ? 0.34 : 0.6)
    }
    return start.axis === 'x' ? x : y
  }
  return {
    ...track,
    gestures: {
      onWheel: gestures.onWheel,
      onPointerDown(e: PointerEvent<HTMLElement>) {
        if (!e.isPrimary) return cancel()
        if (e.button !== 0 || interrupted()) return
        moved.current = false
        if (count < 2 || (e.pointerType === 'touch' && (window.visualViewport?.scale ?? 1) > 1.01)) return
        press.current = { down: e, stride: 1, time: performance.now() }
        gestures.onPointerDown(e)
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        const start = press.current
        if (!start || e.pointerId !== start.down.pointerId) return
        const delta = travel(start, e)
        if (start.axis)
          gestures.onPointerMove({ ...e, clientX: start.down.clientX - delta, clientY: start.down.clientY })
      },
      onPointerUp(e: PointerEvent<HTMLElement>) {
        const start = press.current
        if (!start || e.pointerId !== start.down.pointerId) return
        const delta = travel(start, e)
        press.current = null
        if (!start.axis) {
          gestures.onPointerUp(moved.current ? start.down : e)
          return
        }
        // The curve may still be catching up to a previous swipe. Commit the
        // step relative to the queued photograph, then drop the preview so
        // the one-axis release can't also advance from its fractional origin.
        const drag = delta / Math.max(start.stride, 1)
        const fast = Math.abs(delta) > 22 && performance.now() - start.time < 330
        if (Math.abs(drag) > 0.15 || fast) step(Math.sign(drag) * Math.max(1, Math.round(Math.abs(drag))))
        gestures.onPointerCancel(e)
      },
      onPointerCancel: cancel,
      onLostPointerCapture(e: PointerEvent<HTMLElement>) {
        // The original button gives capture to the stage as dragging starts.
        if (e.pointerId === press.current?.down.pointerId && !e.currentTarget.hasPointerCapture(e.pointerId))
          cancel()
      },
      onClickCapture(e: MouseEvent) {
        if (moved.current && e.detail) {
          e.preventDefault()
          e.stopPropagation()
        }
      },
    },
  }
}
