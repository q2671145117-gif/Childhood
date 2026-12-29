// Four impressions on a warm paper ground. A tint uses the same plate as
// its parent ink. Unprinted forms are left in reserve, with the final edges
// showing faintly as registration marks. The viewport is 400 square.
const pigments = {
  paper: [0, '#fcf3d9'],
  cloud: [0, '#fff8e7'],
  mist: [1, '#c2e2d7'],
  sky: [1, '#87c9c9'],
  water: [1, '#3ca4a6'],
  teal: [1, '#288385'],
  pale: [2, '#fce4a5'],
  wheat: [2, '#f2c065'],
  sun: [2, '#efaa35'],
  leaf: [2, '#a6b85b'],
  blush: [3, '#f4b296'],
  coral: [3, '#e07147'],
  red: [3, '#cc4932'],
  rust: [3, '#993f2c'],
  dusk: [4, '#457273'],
  pine: [4, '#266350'],
  blue: [4, '#1d515f'],
  ink: [4, '#153c3e'],
} as const

export type Tint = keyof typeof pigments
export const dyes = ['water', 'sun', 'red', 'ink'] as const
export type Plate = ReturnType<typeof plate>

export const outline = -1
export const full = (1 << dyes.length) - 1
export function plate(ctx: CanvasRenderingContext2D, mask: number) {
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  function tone(tint: Tint, edge = false) {
    const [layer, value] = pigments[tint]
    if (mask === outline) {
      if (edge) return layer === 4 ? '#343b3c' : layer ? '#a0a2a0' : '#fff'
      if (tint === 'ink') return '#374145'
      if (layer === 4) return '#ededed'
      return '#fff'
    }
    if (layer === 0 || mask & (1 << (layer - 1))) return value
    if (edge) return mask ? '#6356474a' : '#7a644d88'
    return layer === 4 ? '#e5dbc0' : layer === 3 ? '#f2e5cd' : '#f6eacf'
  }
  function draw(path: Path2D, ink?: Tint, edge?: Tint, weight = 1.7) {
    if (ink) {
      ctx.fillStyle = tone(ink)
      ctx.fill(path)
    }
    if (mask === outline && ink && !edge && (pigments[ink][0] === 2 || pigments[ink][0] === 3)) {
      ctx.lineWidth = 1.25
      ctx.strokeStyle = '#626968'
      ctx.stroke(path)
    }
    if (edge) {
      ctx.lineWidth = weight
      ctx.strokeStyle = tone(edge, true)
      ctx.stroke(path)
    }
  }
  const shape = (d: string, tint: Tint, outline?: Tint, width?: number) =>
    draw(new Path2D(d), tint, outline, width)
  const line = (d: string, tint: Tint = 'ink', width = 1.65) => draw(new Path2D(d), undefined, tint, width)
  function oval(x: number, y: number, rx: number, ry: number, tint: Tint, edge?: Tint, weight?: number) {
    const path = new Path2D()
    path.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI)
    draw(path, tint, edge, weight)
  }
  const dot = (x: number, y: number, r: number, tint: Tint, edge?: Tint, weight?: number) =>
    oval(x, y, r, r, tint, edge, weight)
  function box(
    x: number,
    y: number,
    w: number,
    h: number,
    tint: Tint,
    edge?: Tint,
    weight?: number,
    radius = 0,
  ) {
    const path = new Path2D()
    if (radius && path.roundRect) path.roundRect(x, y, w, h, radius)
    else path.rect(x, y, w, h)
    draw(path, tint, edge, weight)
  }
  function group(x: number, y: number, scale: number, body: () => void, deg = 0, squash = 1) {
    ctx.save()
    ctx.translate(x, y)
    if (deg) ctx.rotate((deg * Math.PI) / 180)
    ctx.scale(scale * squash, scale)
    body()
    ctx.restore()
  }
  function crop(d: string, body: () => void) {
    ctx.save()
    ctx.clip(new Path2D(d))
    body()
    ctx.restore()
  }
  return { ctx, mask, tone, shape, line, oval, dot, box, group, crop }
}

// Derive all engraving marks from their position, including on a fresh
// export at a higher resolution. Nothing about the visitor seeds the print.
export function roll(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
