import { useEffect, useState } from 'react'
import { canPrefetch } from './network'

// Give the active print and fonts the first round trip. Rapidly moved
// neighbours only need a contact print. Drop their timers as they pass.
export function useAdjacent(enabled: boolean, identity: string, delay = 1250) {
  const [warm, mark] = useState<string>()
  useEffect(() => {
    if (!enabled || !canPrefetch()) return
    let timer = 0
    const schedule = () => {
      window.clearTimeout(timer)
      if (!document.hidden)
        timer = window.setTimeout(() => {
          if (canPrefetch() && !document.querySelector('dialog[open],.top.expanded')) mark(identity)
        }, delay)
    }
    schedule()
    document.addEventListener('visibilitychange', schedule)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [enabled, identity, delay])
  return enabled && warm === identity && canPrefetch()
}
