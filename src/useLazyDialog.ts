import { useLayoutEffect, useRef, useState, type ComponentType } from 'react'
import { interrupted } from './overlay'

type Visit<P, L> = {
  id: number
  Show: ComponentType<L & P & { close: () => void }>
  snapshot: P
}

// The only history entry is a per-visit token. The contents stay in the
// current page, even when the user steps Back and Forward several times.
export function useLazyDialog<P extends object, L extends object = object>(
  name:
    | 'prism'
    | 'compare'
    | 'postcard'
    | 'letterpress'
    | 'reply'
    | 'meadow'
    | 'turntable'
    | 'orderTicket'
    | 'slideDial',
  load: () => Promise<{ default: Visit<P, L>['Show'] }>,
  snapshot: () => P,
  onShow?: () => void,
) {
  const entry = useRef<HTMLButtonElement>(null)
  const latest = useRef({ snapshot, onShow })
  const [shown, display] = useState<Visit<P, L>>()
  const last = useRef<Visit<P, L> | undefined>(undefined)
  const [busy, wait] = useState(false)
  const [failed, fail] = useState(false)
  useLayoutEffect(() => {
    latest.current = { snapshot, onShow }
  })
  useLayoutEffect(() => {
    const sync = () => {
      const visit = last.current
      if (visit && history.state?.[name] === visit.id) {
        latest.current.onShow?.()
        display(visit)
      } else display(undefined)
    }
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [name])
  const blocked = () =>
    name === 'turntable'
      ? document.hidden || !!document.querySelector('dialog[open], .viewer-wait')
      : interrupted()
  const open = async (trigger?: { currentTarget: HTMLButtonElement }) => {
    if (busy || blocked()) return
    const current = trigger?.currentTarget ?? entry.current
    const path = location.hash
    wait(true)
    fail(false)
    try {
      const { default: Show } = await load()
      if (
        !current?.isConnected ||
        current.closest('[inert]') ||
        path !== location.hash ||
        history.state?.light ||
        blocked()
      )
        return
      current.focus({ preventScroll: true })
      const visit = { Show, id: Date.now(), snapshot: latest.current.snapshot() }
      last.current = visit
      history.pushState({ ...history.state, [name]: visit.id }, '')
      latest.current.onShow?.()
      display(visit)
    } catch {
      fail(true)
    } finally {
      wait(false)
    }
  }
  return {
    entry,
    shown,
    open,
    busy,
    failed,
    forget: () => {
      // No future Forward can reopen a visit whose selection no longer exists.
      last.current = undefined
      display(undefined)
    },
    close: () => {
      if (shown && history.state?.[name] === shown.id) history.back()
      else display(undefined)
    },
  }
}
