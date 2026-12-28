import { useEffect, useState } from 'react'
import { canPrefetch } from './network'

type Options = {
  delay?: number
  waitFor?: () => Promise<unknown>
  aboveFold?: boolean
}

// Give the active print and fonts the first round trip. Rapidly moved
// neighbours only need a contact print. Drop their timers as they pass.
export function useAdjacent(
  enabled: boolean,
  identity: string,
  { delay = 1250, waitFor, aboveFold = false }: Options = {},
) {
  const [warm, mark] = useState<string>()
  useEffect(() => {
    if (!enabled || !canPrefetch()) return
    let timer = 0
    // A reader already in the album needs this screen's pictures first.
    // Keep any existing prints mounted, and resume on a return to the cover.
    const away = () => aboveFold && scrollY > innerHeight * 0.2
    const resume = () => {
      if (away()) return
      window.removeEventListener('scroll', resume)
      schedule()
    }
    const schedule = () => {
      window.clearTimeout(timer)
      timer = 0
      if (document.hidden) return
      const request = window.setTimeout(async () => {
        if (waitFor) await waitFor()
        if (timer !== request || !canPrefetch()) return
        if (away()) window.addEventListener('scroll', resume, { passive: true })
        else if (!document.querySelector('dialog[open],.top.expanded')) mark(identity)
      }, delay)
      timer = request
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      window.clearTimeout(timer)
      timer = 0
      window.removeEventListener('scroll', resume)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [enabled, identity, delay, waitFor, aboveFold])
  return enabled && warm === identity && canPrefetch()
}
