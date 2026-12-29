import { useLayoutEffect, useState } from 'react'

type Engine = typeof import('./homeMotion')
let loaded: Engine | undefined
let request: Promise<Engine> | undefined
const fullMotion = () => matchMedia('(prefers-reduced-motion: no-preference)')

// A restored position needs the engine immediately. A cold opening can
// let the high resolution photo finish before sharing its bandwidth.
export function prepareHomeMotion() {
  if (!fullMotion().matches) return
  return (request ??= import('./homeMotion')
    .then((motion) => (loaded = motion))
    .catch((error) => {
      request = undefined
      throw error
    }))
}

export function useHomeMotion(staged: boolean) {
  const [engine, set] = useState(() => loaded)
  useLayoutEffect(() => {
    if (!staged || engine) return // GSAP's own media context now manages preference changes.
    let active = true
    const preference = fullMotion()
    const enable = () => {
      void prepareHomeMotion()?.then(
        (motion) => {
          if (active) set(motion)
        },
        () => undefined,
      )
    }
    preference.addEventListener('change', enable)
    window.addEventListener('online', enable)
    enable()
    return () => {
      active = false
      preference.removeEventListener('change', enable)
      window.removeEventListener('online', enable)
    }
  }, [engine, staged])
  return engine
}

// With no saved scroll position the first frame is pure CSS. Allow the
// header and the opening to paint before measuring the rest of the scroll.
// A restored page or an immediate scroll needs the timeline synchronously.
export function afterOpeningFrame(setup: () => () => void) {
  if (history.state?.y || window.scrollY) return setup()
  let stop: (() => void) | undefined
  const cancel = () => {
    window.removeEventListener('scroll', start)
    cancelAnimationFrame(frame)
  }
  const start = () => {
    cancel()
    stop = setup()
  }
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(start)
  })
  window.addEventListener('scroll', start, { passive: true, once: true })
  return () => {
    cancel()
    stop?.()
  }
}
