import { useLayoutEffect, useRef, useState } from 'react'

const isFull = () => document.fullscreenElement === document.documentElement
const leave = () => document.exitFullscreen().catch(() => {})

// A print can open on top of a fullscreen screening. Both controls reflect
// the same document, but only the view that requested fullscreen owns it.
export function useFullView(enabled = true) {
  const [screen, reflect] = useState(isFull)
  const owner = useRef(false)
  const busy = useRef(false)
  const mounted = useRef(false)
  useLayoutEffect(() => {
    if (!enabled) return
    mounted.current = true
    const sync = () => {
      if (!isFull()) owner.current = false
      reflect(isFull())
    }
    sync()
    document.addEventListener('fullscreenchange', sync)
    return () => {
      mounted.current = false
      document.removeEventListener('fullscreenchange', sync)
      if (owner.current && isFull()) void leave()
      owner.current = false
    }
  }, [enabled])

  async function toggleScreen() {
    if (!mounted.current || busy.current || !document.fullscreenEnabled) return
    busy.current = true
    try {
      if (isFull()) await leave()
      else if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen()
        if (!mounted.current && isFull()) await leave()
        else owner.current = isFull()
      }
    } catch {
      // Browsers may decline a request, e.g. during an orientation change.
      // Leave all the in-page controls intact.
    } finally {
      busy.current = false
      if (mounted.current) reflect(isFull())
    }
  }
  return { screen, toggleScreen }
}
