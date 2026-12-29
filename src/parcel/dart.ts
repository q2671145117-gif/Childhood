import { pageWidth, pageHeight } from './writing.ts'

// A dart folded from an A-series sheet. All the creases meet at the
// centre of the top edge. Split the original into rigid triangles along
// the preimage of each crease, including the lower corners of the page.
const width = pageWidth / 2
const height = pageHeight
const rad = Math.PI / 180
const keel = 8 * rad
const nose = Math.PI / 4
const wing = nose / 2
const spokes = [
  0,
  keel,
  Math.atan(width / height),
  wing,
  nose - keel,
  nose,
  nose + keel,
  nose + wing,
  2 * nose - keel,
  2 * nose,
]

type Position = { x: number; y: number; z: number }
const edge = (angle: number) => {
  const tangent = Math.tan(angle)
  return { x: Math.min(width, height * tangent), y: Math.min(height, width / tangent) }
}
export const panels = [-1, 1].flatMap((side) =>
  spokes.slice(1).map((end, i) => {
    const start = spokes[i]
    let angle = (start + end) * 0.5
    const corner = angle > nose
    if (corner) angle = 2 * nose - angle
    const peak = angle > wing
    if (peak) angle = 2 * wing - angle
    const a = edge(start),
      b = edge(end)
    return {
      side,
      a: { x: a.x * side, y: a.y },
      b: { x: b.x * side, y: b.y },
      corner,
      peak,
      tip: angle > keel,
    }
  }),
)
type Panel = (typeof panels)[number]

const hinge = (axis: number, turn: number) => {
  const u = Math.sin(axis),
    v = Math.cos(axis),
    s = Math.sin(turn),
    c = Math.cos(turn)
  return (p: Position) => {
    const along = p.x * u + p.y * v,
      away = p.x * v - p.y * u
    const d = away * c - p.z * s
    p.z = away * s + p.z * c
    p.x = u * along + v * d
    p.y = v * along - u * d
  }
}

const clamp = (n: number) => Math.min(1, Math.max(0, n))
const smooth = (p: number) => p * p * (3 - 2 * p)
const ease = (ms: number, start: number, span: number) => smooth(clamp((ms - start) / span))
const mix = (a: number, b: number, p: number) => a + (b - a) * p
const turn = (ms: number, start: number, span: number) => Math.PI * ease(ms, start, span)

export const takeoff = 3180
export const airborne = 4760
export const endOfFlight = takeoff + airborne

export function origami(ms: number) {
  const spine = hinge(0, 1.25 * ease(ms, 1850, 760))
  const spread = hinge(keel, -1.15 * ease(ms, 2260, 710))
  const folds = [0, 140].map((delay) => ({
    first: hinge(nose, turn(ms, 340 + delay, 680)),
    second: hinge(wing, turn(ms, 1080 + delay, 680)),
  }))
  return (panel: Panel, x: number, y: number) => {
    const p = { x: panel.side * x, y, z: 0 }
    const crease = folds[panel.side > 0 ? 1 : 0]
    if (panel.corner) crease.first(p)
    if (panel.peak) crease.second(p)
    if (panel.tip) spread(p)
    spine(p)
    p.x *= panel.side
    return p
  }
}

// Three tangent-continuous arcs over the water. The last glide points
// at the sun in Evening, including after a portrait/landscape rotation.
export function overWater(width: number, height: number, t: number) {
  const tall = width / height <= 0.94
  const sun = tall ? [0.675, 0.308] : [0.741, 0.472]
  const rise = tall ? 0.25 : 0.36
  const route = [
    [0.5, 0.49],
    [0.66, 0.42],
    [0.91, 0.6],
    [0.83, 0.43],
    [0.75, 0.26],
    [0.32, rise - 0.17],
    [0.18, rise],
    [0.04, rise + 0.17],
    [0.41, sun[1] + 0.18],
    sun,
  ]
  const step = Math.min(2, Math.floor(t * 3)),
    p = t * 3 - step,
    q = 1 - p
  const [a, b, c, d] = route.slice(3 * step, 3 * step + 4)
  const axis = (i: number) =>
    q * q * q * a[i] + 3 * p * q * q * b[i] + 3 * p * p * q * c[i] + p * p * p * d[i]
  const slope = (i: number) => q * q * (b[i] - a[i]) + 2 * p * q * (c[i] - b[i]) + p * p * (d[i] - c[i])
  return {
    x: width * axis(0),
    y: height * axis(1),
    yaw: Math.atan2(height * slope(1), width * slope(0)) + Math.PI / 2,
  }
}

export type Frame = { x: number; y: number; width: number; height: number }
export function camera(w: number, h: number, sheet: Frame, ms: number) {
  const t = clamp((ms - takeoff) / airborne)
  const flight = overWater(w, h, t)
  const align = ease(ms, 0, 760)
  const bank = hinge(0, -0.11 * Math.sin(Math.PI * ease(ms, 600, 2200)) + 0.76 * Math.sin(3 * Math.PI * t))
  const pitch = hinge(
    Math.PI / 2,
    -0.13 * Math.sin(Math.PI * align) - 0.54 * ease(ms, 2060, 1100) - 0.36 * Math.sin(3 * Math.PI * t) ** 2,
  )
  const angle = flight.yaw * ease(ms, 2420, 760) - 0.077 * Math.sin(Math.PI * ease(ms, 0, 2400))
  const co = Math.cos(angle),
    si = Math.sin(angle)
  const x = mix(sheet.x + sheet.width / 2, flight.x, align)
  const y = mix(sheet.y + sheet.height / 2, flight.y, align)
  const broad = Math.min((w * 0.67) / pageWidth, (h * 0.68) / height)
  const far = Math.min(w * 0.393, h * 0.38) / height
  const display = mix(broad, far, ease(ms, 2420, 880))
  const scale = mix(sheet.width / pageWidth, display * (1 - 0.62 * t - 0.38 * t ** 3), align)
  const fly = origami(ms)
  const tilt = ease(ms, 1850, 1100)
  return {
    x,
    y,
    scale,
    t,
    project(panel: Panel, x: number, y: number) {
      const p = fly(panel, x, y)
      p.y -= height * 0.5
      p.z -= 32 * tilt
      bank(p)
      pitch(p)
      return { x: p.x * co - p.y * si, y: p.x * si + p.y * co, z: p.z }
    },
  }
}
