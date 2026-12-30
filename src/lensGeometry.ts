// All positions are in viewport CSS pixels. Only the crop is in units of
// the already decoded image. No dependency on a file's original resolution.
export type Spot = { x: number; y: number }
export type Extent = { width: number; height: number }
export type Inspection = Spot & { touch: boolean; pinned: boolean }

export const defaultPower = 3
export const aperture = 0.87
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

export function paper(stage: Extent, photo: Extent) {
  const fit = Math.min(stage.width / photo.width, stage.height / photo.height)
  const width = photo.width * fit
  const height = photo.height * fit
  return { width, height, left: (stage.width - width) / 2, top: (stage.height - height) / 2 }
}

export function glass(
  stage: Extent,
  photo: Extent,
  spot: Spot,
  touch: boolean,
  power = defaultPower,
  available = stage.height,
) {
  const { width, height } = stage
  const print = paper(stage, photo)
  const x = clamp(spot.x, print.left, width - print.left)
  const y = clamp(spot.y, print.top, height - print.top)
  // The controls sit on the matte. Reserve their strip for the glass only,
  // without cropping the picture or making its bottom pixels unreachable.
  const ceiling = clamp(available, 1, height)
  const short = Math.min(width, height)
  const ideal = Math.min(174, Math.round(short * (short < 560 ? 0.29 : 0.19)))
  const gutter = Math.min(12, short * 0.08)
  const free = Math.floor(Math.max(print.top, print.left) / 2 - gutter)
  // A smaller lens in the mount is preferable to covering the photograph.
  // Even at the middle of a square display leave a fingertip of space
  // between the cursor and the edge of the glass.
  const clearance = Math.min(44, short * 0.11)
  const floating = Math.floor((Math.max(width, ceiling) / 2 - gutter - clearance) / 2)
  const radius = Math.max(
    1,
    Math.min(
      Math.floor(ceiling / 2 - gutter),
      ideal,
      touch ? (free >= ideal * 0.72 ? free : floating) : ideal,
    ),
  )
  const safe = radius + gutter
  const gap = radius + clearance
  let cx = x
  let cy = y
  if (touch) {
    // A wide print leaves room for a stationary optical bench above it.
    // Else favour the side with space for the reader's finger.
    if (print.top >= 2 * safe) cy = print.top / 2
    else if (print.left >= 2 * safe) cx = width - print.left / 2
    else if (ceiling > width) cy += y < safe + gap ? gap : -gap
    else cx += x < safe + gap ? gap : -gap
  }
  cx = clamp(cx, safe, width - safe)
  cy = clamp(cy, safe, ceiling - safe)

  // Move the sampled area slightly inwards at an edge, leaving a sliver
  // of the dark mount. Even a corner stays inside the *round* aperture.
  const half = (radius * aperture) / power
  const aim = (at: number, span: number) => {
    const margin = Math.min(half * 0.6, span / 2)
    return clamp(at, margin, span - margin) / span
  }
  const u = aim(x - print.left, print.width)
  const v = aim(y - print.top, print.height)
  return { x, y, cx, cy, radius, u, v, width: print.width, height: print.height }
}
