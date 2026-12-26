export function savesData() {
  return !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
}

export function canPrefetch() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string; downlink?: number; rtt?: number }
  }
  if (!connection) return true
  if (connection.saveData || ['slow-2g', '2g', '3g'].includes(connection.effectiveType || '')) return false
  return (!connection.downlink || connection.downlink >= 1.85) && (!connection.rtt || connection.rtt < 500)
}

// Older WebKit versions can cancel fetch but cannot compose abort signals.
// Detach the forwarding listener when either the parent or the timer wins.
export function deadline(ms: number, parent?: AbortSignal): AbortSignal {
  if (parent?.aborted) return parent
  if (typeof AbortSignal.timeout === 'function') {
    if (!parent) return AbortSignal.timeout(ms)
    if (typeof AbortSignal.any === 'function') return AbortSignal.any([parent, AbortSignal.timeout(ms)])
  }
  const request = new AbortController()
  const stop = () => {
    clearTimeout(timer)
    parent?.removeEventListener('abort', stop)
    request.abort()
  }
  const timer = setTimeout(stop, ms)
  parent?.addEventListener('abort', stop, { once: true })
  return request.signal
}
