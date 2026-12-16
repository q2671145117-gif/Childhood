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

export function readExhibition(archive: string) {
  const pending = opening
  opening = undefined
  return pending ?? snapshot(archive)
}
