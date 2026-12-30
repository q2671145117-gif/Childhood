export const limit = 8
export type Shape = 'wide' | 'tall' | 'square'
export type Style = 'halo' | 'window' | 'paper' | 'reel'
export type Focus = { x: number; y: number; zoom: number }
export type Settings = { shape: Shape; style: Style; seconds: number; compact: boolean }
export type Print = {
  id: number
  image: HTMLCanvasElement
  light: HTMLCanvasElement
  focus: Focus
}
export const centre = (): Focus => ({ x: 0.5, y: 0.5, zoom: 1 })
export const hold = (n: number, lower = 0, upper = 1) => Math.min(upper, Math.max(lower, n))
export const ease = (n: number) => n * n * (3 - 2 * n)
export const start = (n: number) => Math.max(4, 2 * n)
export const minZoom = 1,
  maxZoom = 1.8

export function dimensions(shape: Shape, short = 720): [number, number] {
  if (shape === 'square') {
    const edge = Math.round((short * 2) / 3) * 2
    return [edge, edge]
  }
  const long = Math.round((short * 8) / 9) * 2
  return shape === 'wide' ? [long, short] : [short, long]
}

// The incoming print has already reached its first pose when the next
// interval starts. The last interval runs into the first one identically.
export function project(n: number, seconds: number, at: number) {
  const loop = at / seconds - Math.floor(at / seconds)
  if (n === 1) {
    const t = 0.5 - 0.5 * Math.cos(loop * 2 * Math.PI)
    return { front: 0, next: 0, move: t, enter: 0, mix: 0, current: 0, loop }
  }
  const span = n * loop
  const front = Math.floor(span) % n
  const next = (front + 1) % n
  const overlap = Math.min(0.34, (n * 1.12) / seconds)
  const t = span - Math.floor(span)
  const step = hold((t + overlap - 1) / overlap)
  const mix = ease(step)
  return {
    front,
    next,
    move: (t + overlap) / (1 + overlap),
    enter: (step * overlap) / (1 + overlap),
    mix,
    current: mix < 0.5 ? front : next,
    loop,
  }
}

export function cutAt(n: number, seconds: number, index: number) {
  return ((index + 0.32) * seconds) / n
}

// Map the same normalised focal point through preview, touch/keyboard
// adjustments and export. The scale can never reveal a background edge.
export function gate(
  width: number,
  height: number,
  ratio: number,
  focus: Focus,
  move: number,
  back: boolean,
) {
  const travel = ease(back ? 1 - move : move)
  const scale = Math.max(width / ratio, height) * focus.zoom * (1 + 0.058 * travel)
  const w = scale * ratio,
    h = scale
  const dx = Math.max(0, w - width),
    dy = Math.max(0, h - height)
  return { x: -dx * focus.x, y: -dy * focus.y, w, h, dx, dy }
}

export function pan(focus: Focus, frame: ReturnType<typeof gate>, x: number, y: number) {
  return {
    ...focus,
    x: frame.dx > 1 ? hold(focus.x - x / frame.dx) : focus.x,
    y: frame.dy > 1 ? hold(focus.y - y / frame.dy) : focus.y,
  }
}

export function shift<T>(shots: readonly T[], index: number, dest: number) {
  const result = shots.slice()
  const [shot] = result.splice(index, 1)
  result.splice(dest, 0, shot)
  return result
}
type Point = { x: number; y: number }
export function grip(points: Iterable<Point>) {
  const [a, b] = points
  return b
    ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)) }
    : { ...a, d: 0 }
}

// Solve the focal point from the source pixel under the initial fingers.
// On hitting an edge permit zooming but never introduce a black bar.
export function reframe(
  width: number,
  height: number,
  ratio: number,
  focus: Focus,
  move: number,
  back: boolean,
  from: ReturnType<typeof grip>,
  to: ReturnType<typeof grip>,
) {
  const old = gate(width, height, ratio, focus, move, back)
  if (!from.d || !to.d) return pan(focus, old, to.x - from.x, to.y - from.y)
  const zoom = hold(Math.round(((focus.zoom * to.d) / from.d) * 100) / 100, minZoom, maxZoom)
  const next = gate(width, height, ratio, { ...focus, zoom }, move, back)
  const x = (from.x - old.x) / old.w,
    y = (from.y - old.y) / old.h
  return {
    x: next.dx > 1 ? hold((x * next.w - to.x) / next.dx) : focus.x,
    y: next.dy > 1 ? hold((y * next.h - to.y) / next.dy) : focus.y,
    zoom,
  }
}
