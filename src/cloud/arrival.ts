import { prepareFirstPrint, discardFirstPrint } from './firstCover'
import { cloud } from './environment'
import { fetchPublicArchive } from './catalog'
import { emptySettings, publicSettings } from './settings'
import { separateEntry } from '../roomPlan'

type Reads = [Promise<Response>, Promise<Response>]

function snapshot(archive: string, started?: Reads) {
  const catalogue = fetchPublicArchive(archive, cloud?.region, started?.[0])
  const settings = publicSettings(started?.[1]).catch(() => emptySettings)
  return { catalogue, settings }
}

function claim() {
  // The document starts exactly the two ordinary public requests, in
  // parallel with this module. Claim those promises once, even on failure.
  const script = document.getElementById('first-light') as (HTMLElement & { reads?: Reads }) | null
  const started = script?.reads
  if (script) delete script.reads
  return started
}

function begin(archive: string) {
  const result = snapshot(archive, claim())
  // Neither the catalogue alone nor the curator's list alone is sufficient.
  void Promise.all([result.catalogue, result.settings])
    .then(([{ photos }, settings]) => {
      if (!superseded) prepareFirstPrint(photos, settings.covers)
    })
    .catch(() => undefined)
  return result
}

let superseded = false
let opening =
  cloud && !separateEntry.test(location.hash.replace(/^#\//, '')) ? begin(cloud.archive) : undefined
if (opening) window.addEventListener('pagehide', discardOpening, { once: true })

// Entering the separate studio before the runtime finishes or leaving the
// page invalidates even an already-resolved but unclaimed public snapshot.
export function discardOpening() {
  claim()
  opening = undefined
  superseded = true
  discardFirstPrint()
}

// A restored page can announce visibility, pageshow and connectivity together.
// Only combine notifications waiting to be dispatched. Once a read has started,
// a later refresh must check permissions again even if that read is still pending.
type Snapshot = ReturnType<typeof snapshot>
const queued = new Map<string, Promise<Snapshot>>()

export function readExhibition(archive: string) {
  if (opening && archive === cloud?.archive) {
    const initial = opening
    opening = undefined
    return initial
  }
  discardOpening()
  const pending = queued.get(archive)
  if (pending) return pending
  const next = new Promise<Snapshot>((resolve) => {
    setTimeout(() => {
      queued.delete(archive)
      resolve(snapshot(archive))
    }, 0)
  })
  queued.set(archive, next)
  return next
}
