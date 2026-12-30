import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

// An expanded monitor is a view of the same editor. Browser Back should
// return to the exact cut, including the scroll position on short phones.
// Only the visit number enters history. Replacing a file expires its visit.
export function useLargePreview(
  sheet: RefObject<HTMLDialogElement | null>,
  file: object | null,
  available: boolean,
  selectors = { body: '.adm-body', button: '.film-size' },
) {
  const [large, show] = useState(false)
  const token = useRef(0)
  const top = useRef(0)
  const body = () => sheet.current?.querySelector<HTMLElement>(selectors.body)
  const button = () => sheet.current?.querySelector<HTMLButtonElement>(selectors.button)

  useLayoutEffect(() => {
    if (!file || !available) {
      if (large) dismiss()
      token.current = 0
      return
    }
    const sync = () => {
      const next = !!token.current && token.current === history.state?.rehearsal
      if (next) top.current = body()?.scrollTop ?? 0
      show(next)
    }
    window.addEventListener('popstate', sync)
    return () => {
      window.removeEventListener('popstate', sync)
      token.current = 0
    }
  }, [file, available])

  useLayoutEffect(() => {
    if (!large && !token.current) return
    const host = body()
    if (host) host.scrollTop = large ? 0 : top.current
    button()?.focus({ preventScroll: true })
  }, [large])

  function dismiss() {
    if (token.current && history.state?.rehearsal === token.current) history.back()
    show(false)
  }
  function toggle() {
    if (large) return dismiss()
    if (!file || !available) return
    top.current = body()?.scrollTop ?? 0
    token.current = Date.now()
    history.pushState({ ...history.state, rehearsal: token.current }, '')
    show(true)
  }
  return { large, toggle, dismiss }
}
