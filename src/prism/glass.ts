// A single chamber of cut glass, reflected alternately in both mirrors.
// Every colour is a plain pigment. No image, title, key or person enters
// this renderer. A stopped phase can be rendered at any DPI for printing.
type Pen = CanvasRenderingContext2D
type RGB = [number, number, number]
export type Shape = 'bloom' | 'star' | 'frost'
export const patterns = {
  bloom: { name: '花瓣', count: 6 },
  star: { name: '星芒', count: 5 },
  frost: { name: '雪晶', count: 8 },
}
const night: RGB = [4, 18, 35],
  white: RGB = [255, 251, 229],
  gold: RGB = [238, 180, 81]
const { PI, sin, cos } = Math
const circle = 2 * PI
const parse = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
const mix = (a: RGB, b: RGB, t: number) => a.map((v, i) => v + (b[i] - v) * t) as RGB
const ink = (c: RGB, a = 1) => 'rgba(' + c.map(Math.round).join(',') + ',' + a + ')'
function luminous(c: RGB): RGB {
  const gray = c.reduce((a, b) => a + b) / 3
  const saturated = c.map((v) => Math.min(255, Math.max(0, gray + (v - gray) * 1.52))) as RGB
  return mix(saturated, white, Math.max(0, (148 - gray) / 460))
}
function pool(ctx: Pen, x: number, y: number, r: number, c: RGB, opacity: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, ink(c, opacity))
  g.addColorStop(1, ink(c, 0))
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}
function disk(ctx: Pen, x: number, y: number, r: number, fill: string | CanvasGradient) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, circle)
  ctx.fillStyle = fill
  ctx.fill()
}
function pearl(ctx: Pen, x: number, y: number, r: number, hue: RGB) {
  const g = ctx.createRadialGradient(x - r * 0.26, y - r * 0.38, 0.01, x, y, r)
  g.addColorStop(0, '#fffffb')
  g.addColorStop(0.22, ink(mix(hue, white, 0.48)))
  g.addColorStop(0.65, ink(hue, 0.82))
  g.addColorStop(0.91, ink(mix(hue, night, 0.77)))
  g.addColorStop(1, ink(white, 0.9))
  disk(ctx, x, y, r, g)
  disk(ctx, x - r * 0.31, y - r * 0.43, r * 0.18, '#fffff8de')
}
function gem(ctx: Pen, x: number, y: number, len: number, w: number, angle: number, hue: RGB) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  const corners = [
    [-len, 0],
    [-0.2 * len, -w],
    [len, 0],
    [0.12 * len, w],
    [-len, 0],
  ]
  const stops = [white, hue, night, white, white]
  for (let i = 0; i < 4; i++) {
    ctx.beginPath()
    const [a, b] = corners[i]
    ctx.moveTo(a, b)
    ctx.lineTo(corners[i + 1][0], corners[i + 1][1])
    ctx.lineTo(-0.26 * len, -w * 0.09)
    ctx.closePath()
    const glow = ctx.createLinearGradient(a, b, 0.15 * len, w * 0.09)
    glow.addColorStop(0, ink(mix(hue, stops[i], i === 0 ? 0.87 : i === 2 ? 0.87 : 0.58)))
    glow.addColorStop(1, ink(mix(hue, stops[i + 1], 0.43)))
    ctx.fillStyle = glow
    ctx.fill()
    ctx.strokeStyle = ink(mix(hue, white, 0.4), 0.41)
    ctx.lineWidth = 0.7
    ctx.stroke()
  }
  ctx.restore()
}
function petal(
  ctx: Pen,
  x: number,
  y: number,
  r: number,
  w: number,
  angle: number,
  c: RGB,
  round: boolean,
  etch = false,
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  const stem = mix(c, night, 0.75),
    tip = mix(c, white, 0.68)
  const paint = ctx.createLinearGradient(-r * 0.33, -w, r * 0.5, w)
  paint.addColorStop(0, ink(tip, 0.86))
  paint.addColorStop(0.14, ink(c, 0.94))
  paint.addColorStop(0.51, ink(mix(c, night, 0.4), 0.89))
  paint.addColorStop(0.6, ink(c, 0.84))
  paint.addColorStop(0.86, ink(stem, 0.89))
  paint.addColorStop(1, ink(c, 0.78))
  ctx.beginPath()
  ctx.moveTo(-r, 0)
  if (round) {
    ctx.bezierCurveTo(-0.53 * r, -w, 0.92 * r, -w * 1.7, r, 0)
    ctx.bezierCurveTo(0.92 * r, 1.52 * w, -r * 0.4, w, -r, 0)
  } else {
    ctx.bezierCurveTo(-r * 0.58, -w * 1.12, r * 0.04, -w * 1.44, r, 0)
    ctx.bezierCurveTo(r * 0.33, w * 1.12, -r * 0.42, w * 1.08, -r, 0)
  }
  ctx.closePath()
  ctx.fillStyle = paint
  ctx.fill()
  ctx.lineWidth = 1.9
  ctx.strokeStyle = '#090e29b8'
  ctx.stroke()
  ctx.clip()
  ctx.strokeStyle = ink(tip, 0.72)
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(-r, 0)
  ctx.quadraticCurveTo(-0.28 * r, -w * 0.21, r, 0)
  ctx.quadraticCurveTo(-0.45 * r, w * 0.3, -r, 0)
  ctx.fillStyle = ink(white, 0.27)
  ctx.fill()
  if (etch) {
    ctx.beginPath()
    for (let i = 0; i < 7; i++) {
      const u = -0.83 * r + r * 0.177 * i
      ctx.moveTo(u, 1)
      ctx.quadraticCurveTo(u + 0.32 * r, -0.39 * w, u + 0.34 * r, -1.1 * w)
    }
    ctx.lineWidth = 0.7
    ctx.strokeStyle = ink(white, 0.49)
    ctx.stroke()
  }
  pool(ctx, 0.57 * r, -0.4 * w, w, white, 0.34)
  ctx.restore()
}
function etch(ctx: Pen, r: number, color: RGB, alpha: number, angle: number, size = 1) {
  ctx.beginPath()
  ctx.arc(0, 0, r, -0.1, angle + 0.1)
  ctx.strokeStyle = ink(color, alpha)
  ctx.lineWidth = size
  ctx.stroke()
}
function chamber(ctx: Pen, colors: RGB[], shape: Shape, t: number) {
  const n = patterns[shape].count
  const slice = PI / n
  const [lead, light, middle, dark, echo] = colors
  const petalled = shape === 'bloom',
    snow = shape === 'frost'
  const gradient = ctx.createRadialGradient(0, 0, 3, 0, 0, 510)
  gradient.addColorStop(0, ink(mix(middle, night, 0.22)))
  gradient.addColorStop(0.27, ink(mix(lead, night, 0.81)))
  gradient.addColorStop(0.44, ink(mix(echo, night, 0.45)))
  gradient.addColorStop(0.67, ink(mix(lead, night, 0.83)))
  gradient.addColorStop(0.86, ink(mix(dark, night, 0.82)))
  gradient.addColorStop(1, ink(mix(middle, night, 0.25)))
  ctx.fillStyle = gradient
  ctx.fillRect(-20, -20, 548, 548)
  pool(ctx, 230 + 120 * sin(t * 0.9), 41, 170, lead, 0.77)
  pool(ctx, 440, 135 + 95 * cos(t), 137, middle, 0.67)
  for (let i = 0; i < 43; i++) {
    const r = 342 + 128 * sin(i * 63.789 + sin(t) * 0.4)
    const v = slice * (0.5 + 0.57 * cos(i * 349.785 + t * 0.28))
    const x = r * cos(v),
      y = r * sin(v)
    if (i % 3 === 0) gem(ctx, x, y, 12 + 6 * sin(t + i), 8, t * 0.52 + i, colors[i % 5])
    else disk(ctx, x, y, 3 + 2 * cos(i * 117.38), ink(white, 0.19 + 0.14 * sin(i)))
  }
  const location = (r: number, a: number): [number, number] => [r * cos(a * slice), r * sin(a * slice)]
  // The outer leaves turn in the opposite direction to the inner barrel.
  const a = 1 + 0.33 * cos(t * 0.74)
  const b = 0.49 + 0.25 * sin(t * 0.83)
  const c = 0.04 + 0.21 * sin(t * 0.68 + 1)
  petal(ctx, ...location(395, a), 181, 64, a * slice - 0.65 * sin(t - 1), light, petalled, true)
  petal(ctx, ...location(386, c), 171, 64, c * slice + 0.57 * cos(t), lead, false, true)
  petal(ctx, ...location(397, b), 133, 34, b * slice + 0.74 * sin(t * 0.5), middle, petalled)
  for (let i = 0; i < 4; i++) {
    const phase = t * 0.71 + i * 1.7
    const v = 0.5 + 0.43 * cos(phase)
    const r = 419 + 65 * sin(phase)
    gem(ctx, ...location(r, v), snow ? 29 : 44, snow ? 9 : 15, phase, colors[i])
  }
  etch(ctx, 476, white, 0.54, slice)
  etch(ctx, 471, gold, 0.8, slice, 2.2)
  for (let j = 0; j < 11; j++) {
    const x = (j + 0.55) / 11
    pearl(ctx, ...location(463, x), 3.2 + (j % 3 === 2 ? 2.3 : 0), j % 3 === 2 ? white : gold)
  }
  const s = sin(t * 0.8),
    g = 0.52 + 0.34 * cos(t - 0.72)
  if (snow) {
    for (let j = 0; j < 4; j++) {
      const r = 151 + 44 * j
      gem(ctx, ...location(r, g), 99, 13, -0.39 + j * 0.43 + 0.55 * s, j % 2 ? middle : light)
    }
    gem(ctx, ...location(229, 1), 180, 18, slice, echo)
    gem(ctx, ...location(210, 0.1), 144, 24, 0.06, lead)
  } else {
    petal(ctx, ...location(235, g), 147, 59, 0.58 + cos(t + 1.07) * 0.85, echo, petalled, true)
    petal(ctx, ...location(235, 1 + 0.32 * s), 150, 61, slice + 0.44 * sin(t + 1.4), lead, petalled, true)
    petal(ctx, ...location(217, 0), 138, 62, 0.28 * cos(t * 0.67), dark, false)
    petal(ctx, ...location(223, 0.12), 106, 34, 0.39 * cos(t * 0.67), light, petalled, true)
  }
  const crown = 195 + 47 * cos(t)
  gem(ctx, ...location(crown, 1 + 0.15 * s), petalled ? 54 : 116, 23 + 0.86 * n, slice - 0.19 * s, middle)
  pearl(ctx, ...location(313 + 45 * sin(t * 0.89), 0.45), 12, gold)
  for (let j = 0; j < 6; j++) {
    const u = (j + 1) / 7,
      r = 165 + 14 * cos(u * PI * 2 + t)
    pearl(ctx, ...location(r, u), j === 3 ? 7 : 4.4, j % 2 ? gold : light)
  }
  const inner = 127 + 20 * cos(t * 0.71)
  petal(ctx, ...location(inner * 0.54, 1), inner * 0.71, 36, slice + sin(t * 0.9) * 0.18, echo, false)
  petal(ctx, ...location(inner * 0.57, 0.03), inner * 0.51, 22, 0.19 * cos(t + 0.4), lead, petalled)
  gem(ctx, ...location(82, 0.43), 53, 11, 0.52 + 0.49 * sin(t), light)
  etch(ctx, 45, white, 0.87, slice)
  gem(ctx, ...location(34, 0), 36, 13, 0.09, lead)
  pearl(ctx, ...location(60, 1), 6.7, gold)
  // A few bright imperfections prevent the mirrored surfaces becoming flat.
  ctx.globalCompositeOperation = 'screen'
  for (let j = 0; j < 23; j++) {
    const r = 80 + 380 * (0.5 + 0.5 * cos(j * 125.34))
    const xy = location(r, 0.48 + 0.47 * sin(j * 67.928 + t * 0.33))
    const f = (0.5 + 0.5 * sin(j * 48.282 + 2.64 * t)) ** 5
    if (f > 0.36) pool(ctx, ...xy, f * 26, white, 0.76)
    disk(ctx, ...xy, 1 + 2.3 * f, ink(white, 0.47 + 0.52 * f))
  }
  ctx.globalCompositeOperation = 'source-over'
}

export function glass(canvas: HTMLCanvasElement, swatches: string[], shape: Shape) {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error('没有可用的画布')
  const width = canvas.width
  const r = width / 2
  const count = patterns[shape].count
  const step = PI / count
  const colors = swatches.map((hex) => luminous(parse(hex)))
  const lead = colors[0]
  const accents = [
    lead,
    colors[1] ?? mix(lead, white, 0.67),
    colors[2] ?? gold,
    colors[3] ?? mix(night, lead, 0.64),
    colors[4] ?? mix(lead, white, 0.58),
  ]
  const sector = document.createElement('canvas')
  const bleed = 3
  const size = Math.ceil(r)
  sector.width = size + 2 * bleed
  sector.height = Math.ceil(size * sin(step)) + 2 * bleed
  const wedge = sector.getContext('2d', { alpha: false })!
  wedge.setTransform(size / 500, 0, 0, size / 500, bleed, bleed)
  const wash = ctx.createRadialGradient(0.87 * r, 0.61 * r, r * 0.1, r, r, r)
  wash.addColorStop(0, '#fff8d61a')
  wash.addColorStop(0.6, '#fff6bf00')
  wash.addColorStop(0.92, '#06112821')
  wash.addColorStop(1, '#080c1dd2')
  return (time: number) => {
    chamber(wedge, accents, shape, time)
    ctx.setTransform(1, 0, 0, 1, r, r)
    ctx.fillStyle = ink(night)
    ctx.fillRect(-r, -r, width, width)
    ctx.rotate(time * 0.35)
    for (let n = 0; n < count; n++) {
      for (const sign of [1, -1]) {
        ctx.save()
        ctx.scale(1, sign)
        ctx.beginPath()
        ctx.moveTo(-1, -1.5)
        ctx.lineTo(r + 1, -1.5)
        ctx.arc(0, 0, r + 1, 0, step)
        ctx.lineTo((r + 1) * cos(step) - 0.5, (r + 1) * sin(step) + 1.4)
        ctx.closePath()
        ctx.clip()
        ctx.drawImage(sector, -bleed, -bleed)
        ctx.restore()
      }
      ctx.rotate(2 * step)
    }
    pearl(ctx, 0, 0, r * 0.028, gold)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = wash
    ctx.fillRect(0, 0, width, width)
  }
}
