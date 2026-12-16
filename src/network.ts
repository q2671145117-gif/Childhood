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
