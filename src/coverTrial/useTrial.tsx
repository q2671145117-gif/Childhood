import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Photo } from '../types'

type Trial = (typeof import('./Trial'))['default']
type Visit = { Trial: Trial; host: Element; start: string; token: number; entry: HTMLButtonElement }

// Keep the form and its thumbnail subscriptions intact while the covers
// are being viewed. Never put a draft ID, title or URL in browser history.
export function useTrial(covers: string[], photos: Map<string, Photo>, first: (index: number) => void) {
  const [visit, setVisit] = useState<Visit>()
  const [busy, setBusy] = useState(false)
  const [error, warn] = useState(false)
  const serial = useRef(0)
  const last = useRef<Visit | undefined>(undefined)
  useLayoutEffect(() => {
    const historyChange = () => {
      const back = last.current
      if (!back) return
      const match = history.state?.rehearsal === back.token
      setVisit(match && back.entry.isConnected && !back.entry.disabled ? back : undefined)
    }
    window.addEventListener('popstate', historyChange)
    return () => {
      window.removeEventListener('popstate', historyChange)
      serial.current++
    }
  }, [])
  async function open(button: HTMLButtonElement, start = 0) {
    const host = button.closest('.admin')
    if (!host || visit || busy || !covers[start]) return
    const id = ++serial.current
    setBusy(true)
    warn(false)
    try {
      const { default: Trial } = await import('./Trial')
      if (serial.current !== id || !button.isConnected) return
      const token = Date.now()
      history.pushState({ ...history.state, rehearsal: token }, '')
      last.current = { Trial, start: covers[start], host, token, entry: button }
      setVisit(last.current)
    } catch {
      if (id === serial.current) warn(true)
    } finally {
      if (id === serial.current) setBusy(false)
    }
  }
  function close(index?: number) {
    if (!visit) return
    if (history.state?.rehearsal === visit.token) history.back()
    setVisit(undefined)
    if (index !== undefined) first(index)
    else requestAnimationFrame(() => visit.entry.focus({ preventScroll: true }))
  }
  const room =
    visit && covers.length
      ? createPortal(
          <visit.Trial
            start={visit.start}
            covers={covers}
            photos={photos}
            close={close}
            remember={(id) => {
              last.current = { ...visit, start: id }
            }}
          />,
          visit.host,
        )
      : null
  return { busy, open, error, room }
}
