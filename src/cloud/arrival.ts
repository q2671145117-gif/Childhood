import { cloud } from './environment'
import { fetchPublicArchive } from './catalog'
import { emptySettings, publicSettings } from './settings'

function snapshot(archive: string) {
  return Promise.all([fetchPublicArchive(archive), publicSettings().catch(() => emptySettings)])
}

// On a connected build this small ES module can execute before React. Both
// entry points use the same module URL. Keep only the first in-flight read,
// never a reusable catalogue or a cached response to a failed request.
let opening = cloud ? snapshot(cloud.archive) : undefined

// A fast error may arrive before the UI subscribes. The same rejection is
// handled by the exhibition retry screen. Do not preload the files here:
// no-store responses could cause the same public file to be fetched twice.
void opening?.catch(() => undefined)

// A restored page can announce visibility, pageshow and connectivity together.
// Only combine notifications waiting to be dispatched. Once a read has started,
// a later refresh must check permissions again even if that read is still pending.
const queued = new Map<string, ReturnType<typeof snapshot>>()

export function readExhibition(archive: string) {
  if (opening && archive === cloud?.archive) {
    const initial = opening
    opening = undefined
    return initial
  }
  const pending = queued.get(archive)
  if (pending) return pending
  const next: ReturnType<typeof snapshot> = new Promise((resolve) => {
    setTimeout(() => {
      queued.delete(archive)
      resolve(snapshot(archive))
    }, 0)
  })
  queued.set(archive, next)
  return next
}
