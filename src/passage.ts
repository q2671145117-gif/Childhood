import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { prepare } from './rooms'
import type { Present, Carry } from './scene'
import './passage.css'

export const href = () => location.hash || '#/'
const chapter = (path: string) => path.split('/')[1]
const manager = (path: string) => chapter(path) === 'admin'
type Journey = { destination: string; cancel: () => void }

// The hash stays a normal shareable link. Only a deliberate click receives
// the optical cut. Back, Forward and the full-screen viewer keep native timing.
export function usePage() {
  const [path, show] = useState(href)
  const shown = useRef(path)
  const waiting = useRef<Journey | undefined>(undefined)
  const cut = useRef<ViewTransition | undefined>(undefined)
  const tap = useRef<{ to: string; x: number; y: number; at: number } | null>(null)
  const visit = useCallback(async (next: string, intentional: boolean, carry?: Carry) => {
    if (waiting.current?.destination === next) return
    waiting.current?.cancel()
    if (next === shown.current) return
    cut.current?.skipTransition()
    const from = shown.current
    const point = tap.current
    tap.current = null
    const origin = point?.to === next && performance.now() - point.at < 500 ? point : undefined
    const ready = prepare(next, true)
    const prior = document.querySelector('main')
    if (!prior || manager(from) || manager(next) || !intentional) {
      shown.current = next
      show(next)
      return
    }
    // Keep the last exposure in place during the request. The navigation
    // remains live if the visitor chooses another destination before it arrives.
    const timer = window.setTimeout(() => prior.setAttribute('aria-busy', 'true'), 180)
    const trip = {
      destination: next,
      cancel() {
        clearTimeout(timer)
        prior.removeAttribute('aria-busy')
        prior.inert = false
        waiting.current = undefined
      },
    }
    waiting.current = trip
    prior.inert = true
    await ready
    const print = (crossed = false) => {
      if (waiting.current !== trip || href() !== next) return
      trip.cancel()
      shown.current = next
      flushSync(() => show(next))
      if (crossed) document.querySelector('main')?.setAttribute('data-crossed', '')
    }
    if (waiting.current !== trip || href() !== next) return
    if (
      document.hidden ||
      matchMedia('(prefers-reduced-motion: reduce)').matches ||
      chapter(next) === 'find'
    ) {
      print()
      return
    }
    if (carry?.(prior, () => print(true))) return
    if (!document.startViewTransition) return print()
    const root = document.documentElement
    root.dataset.exposure = chapter(from) === chapter(next) ? 'short' : 'long'
    // The camera, letter and other objects on the desk open like a lens
    // at the reader's touch. A keyboard visit opens from the centre.
    root.style.setProperty('--expose-x', (origin?.x ?? 50) + 'vw')
    root.style.setProperty('--expose-y', (origin?.y ?? 50) + 'vh')
    const transition = document.startViewTransition(() => print(true))
    cut.current = transition
    // Interrupting a view transition rejects ready but still calls print.
    void transition.ready.catch(() => undefined)
    const close = () => {
      if (cut.current === transition) {
        cut.current = undefined
        delete root.dataset.exposure
        root.style.removeProperty('--expose-x')
        root.style.removeProperty('--expose-y')
      }
    }
    void transition.finished.then(close, close)
  }, [])
  const present = useCallback<Present>(
    (next, state, push, carry) => {
      if (history.state?.chapters) history.replaceState(state, '', next)
      else if (push) history.pushState(state, '', next)
      else history.replaceState({ ...history.state, ...state, y: 0 }, '', next)
      void visit(href(), true, carry)
    },
    [visit],
  )
  useEffect(() => {
    let intent = ''
    let clicked = 0
    const reach = (event: PointerEvent) => {
      if (
        !event.isPrimary ||
        event.button ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        event.ctrlKey
      )
        return
      const link = (event.target as Element)?.closest<HTMLAnchorElement>('a[href^="#/"]')
      if (link && !manager(link.hash)) void prepare(link.hash)
    }
    const note = (event: MouseEvent) => {
      if (event.button || event.metaKey || event.altKey || event.shiftKey || event.ctrlKey) return
      const anchor = (event.target as Element)?.closest<HTMLAnchorElement>('a[href^="#/"]')
      intent = anchor?.hash ?? ''
      clicked = performance.now()
      tap.current =
        intent && event.detail && anchor?.closest('main')
          ? {
              to: intent,
              x: (event.clientX / innerWidth) * 100,
              y: (event.clientY / innerHeight) * 100,
              at: clicked,
            }
          : null
      if (intent) void prepare(intent, true)
    }
    const keepKeys = (event: KeyboardEvent) => {
      // While the old room is inert its global arrow handlers must not
      // rewrite the history entry already reserved for the new room.
      if (!waiting.current || event.altKey || event.metaKey || event.ctrlKey) return
      if (event.target === document.body && /^(?:Arrow|Home$|End$| $)/.test(event.key))
        event.stopPropagation()
    }
    const update = () => {
      void visit(href(), intent === href() && performance.now() - clicked < 500)
      intent = ''
    }
    document.addEventListener('pointerdown', reach, { capture: true, passive: true })
    document.addEventListener('click', note, true)
    document.addEventListener('keydown', keepKeys, true)
    window.addEventListener('popstate', update)
    window.addEventListener('hashchange', update)
    return () => {
      document.removeEventListener('pointerdown', reach, true)
      document.removeEventListener('click', note, true)
      document.removeEventListener('keydown', keepKeys, true)
      window.removeEventListener('popstate', update)
      window.removeEventListener('hashchange', update)
      waiting.current?.cancel()
      cut.current?.skipTransition()
    }
  }, [visit])
  return { path, present }
}
