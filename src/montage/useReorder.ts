import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { hold } from './sequence'

type Hand = {
  from: number
  to: number
  x: number
  y: number
  clientX: number
  touch: boolean
  id: number
  held: boolean
  timer: number
}
type Pointer = PointerEvent<HTMLButtonElement>

// Leave a quick swipe to the native scroller. A held print is picked
// up, follows the finger and can be carried beyond the visible frames.
export function useReorder(
  count: number,
  blocked: boolean,
  pick: (i: number) => void,
  move: (i: number, j: number) => void,
) {
  const tape = useRef<HTMLDivElement>(null)
  const hand = useRef<Hand | null>(null)
  const tick = useRef(0)
  const suppress = useRef(false)
  const [drag, set] = useState<{ from: number; to: number }>()
  function clear() {
    cancelAnimationFrame(tick.current)
    if (hand.current) window.clearTimeout(hand.current.timer)
    hand.current = null
    set(undefined)
  }
  useLayoutEffect(() => {
    const el = tape.current!
    const touch = (e: TouchEvent) => {
      if (e.touches.length > 1) clear()
      else if (hand.current?.held && e.cancelable) e.preventDefault()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && hand.current) {
        e.preventDefault()
        e.stopPropagation()
        clear()
      }
    }
    el.addEventListener('touchmove', touch, { passive: false })
    el.addEventListener('touchstart', touch, { passive: true })
    window.addEventListener('blur', clear)
    window.addEventListener('resize', clear)
    document.addEventListener('visibilitychange', clear)
    window.addEventListener('keydown', escape, true)
    return () => {
      clear()
      el.removeEventListener('touchstart', touch)
      el.removeEventListener('touchmove', touch)
      window.removeEventListener('blur', clear)
      window.removeEventListener('resize', clear)
      document.removeEventListener('visibilitychange', clear)
      window.removeEventListener('keydown', escape, true)
    }
  }, [count, blocked])
  function update(g: Hand) {
    const bin = tape.current
    if (!bin || hand.current !== g || !g.held) return
    const first = bin.children[0] as HTMLElement
    const second = bin.children[1] as HTMLElement
    if (!first || !second) return
    const step = second.offsetLeft - first.offsetLeft
    if (!step) return
    const local = g.clientX - bin.getBoundingClientRect().left
    const width = bin.clientWidth,
      w = first.offsetWidth
    const dragAt = hold(local - w / 2, 4, width - w - 4)
    bin.style.setProperty('--held', dragAt + bin.scrollLeft + 'px')
    const to = hold(Math.floor((local + bin.scrollLeft - first.offsetLeft) / step), 0, count - 1)
    if (g.to !== to) {
      g.to = to
      set({ from: g.from, to })
    }
  }
  function roll(g: Hand, last: number) {
    const bin = tape.current
    if (!bin || hand.current !== g || !g.held) return
    const { left, right } = bin.getBoundingClientRect()
    const speed = hold((g.clientX - right + 27) / 26) - hold((left + 27 - g.clientX) / 26)
    const now = performance.now()
    if (speed) {
      bin.scrollLeft += speed * Math.min(32, now - last) * 0.42
      update(g)
    }
    tick.current = requestAnimationFrame(() => roll(g, now))
  }
  function lift(g: Hand) {
    if (hand.current !== g || blocked) return
    g.held = true
    suppress.current = true
    pick(g.from)
    set({ from: g.from, to: g.from })
    update(g)
    roll(g, performance.now())
  }
  function start(e: Pointer, i: number) {
    if (!e.isPrimary || e.button !== 0 || blocked) return
    suppress.current = false
    if (count < 2) return
    clear()
    const g: Hand = {
      from: i,
      to: i,
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      clientX: e.clientX,
      touch: e.pointerType === 'touch',
      timer: 0,
      held: false,
    }
    hand.current = g
    e.currentTarget.setPointerCapture(e.pointerId)
    if (g.touch) g.timer = window.setTimeout(() => lift(g), 345)
  }
  function travel(e: Pointer) {
    const g = hand.current
    if (!g || g.id !== e.pointerId) return
    g.clientX = e.clientX
    if (!g.held) {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 7) return
      if (g.touch) return clear()
      lift(g)
    }
    update(g)
  }
  function finish(e: Pointer) {
    const g = hand.current
    if (!g || g.id !== e.pointerId) return
    if (g.held) {
      g.clientX = e.clientX
      update(g)
      if (!blocked && g.to !== g.from) move(g.from, g.to)
    }
    clear()
  }
  function lost(e: Pointer) {
    if (hand.current?.id === e.pointerId) clear()
  }
  return { tape, drag, suppress, start, travel, finish, lost }
}
