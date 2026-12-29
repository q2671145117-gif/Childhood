import { camera, airborne, endOfFlight, overWater, type Frame } from './dart'
import { layers } from './folds'
import { pageWidth, pageHeight } from './writing'

type Pen = CanvasRenderingContext2D
type Surface = ReturnType<typeof camera>

function wings(g: Pen, view: Surface, front: HTMLCanvasElement, back: HTMLCanvasElement, ms: number) {
  const { from, stack } = layers(view, ms)
  const lift = Math.min(1, Math.max(0, (ms - 2300) / 960))
  g.save()
  g.translate(view.x, view.y)
  g.scale(view.scale, view.scale)
  g.lineJoin = 'round'
  for (const { a, b, edge, nz, nx, ny } of stack) {
    const turn = Math.sign(nz)
    const shade = Math.min(
      0.55,
      Math.max(
        0,
        0.25 * (1 - Math.abs(nz)) +
          turn * (0.26 * nx + 0.12 * ny) +
          (nz < 0 ? 0.075 : 0) +
          lift * (0.04 + 0.22 * view.t),
      ),
    )
    const image = nz > 0 ? front : back
    g.save()
    g.transform(a.x, a.y, b.x, b.y, from.x, from.y)
    g.beginPath()
    g.moveTo(0, 0)
    for (const point of edge) g.lineTo(point.x, point.y)
    g.closePath()
    if (stack.length > 1) {
      g.lineWidth = Math.min(3, 0.8 / view.scale)
      g.strokeStyle = '#f8e9cc'
      g.stroke()
    }
    g.clip()
    g.drawImage(image, -pageWidth / 2, 0, pageWidth, pageHeight)
    if (shade > 0.006) {
      g.fillStyle = 'rgba(79,38,53,' + shade + ')'
      g.fillRect(-pageWidth / 2, 0, pageWidth, pageHeight)
    }
    if (stack.length > 1) {
      g.lineWidth = 1.38
      g.strokeStyle = nz < 0 ? 'rgba(143,85,41,.52)' : 'rgba(121,73,49,.3)'
      g.stroke()
    }
    g.restore()
  }
  g.restore()
}

function wake(g: Pen, w: number, h: number, t: number) {
  const n = 42
  g.save()
  g.lineCap = 'round'
  g.setLineDash([2.5, 5.5])
  const fade = Math.min(1, (1 - t) * 7)
  const tail = Math.max(0, t - 0.25)
  const to = Math.max(0, t - 0.025)
  const start = overWater(w, h, tail)
  const end = overWater(w, h, to)
  const glow = g.createLinearGradient(start.x, start.y, end.x, end.y)
  glow.addColorStop(0, 'rgba(255,242,205,0)')
  glow.addColorStop(0.62, 'rgba(255,244,206,.86)')
  glow.addColorStop(1, 'rgba(255,248,226,.22)')
  g.strokeStyle = glow
  g.lineWidth = 1.7
  g.globalAlpha = fade
  g.beginPath()
  for (let i = 0; i <= n; i++) {
    const p = overWater(w, h, tail + ((to - tail) * i) / n)
    if (i === 0) g.moveTo(p.x, p.y)
    else g.lineTo(p.x, p.y)
  }
  g.stroke()
  for (let i = 0; i < 45; i++) {
    const born = i / 48
    const age = ((t - born) * airborne) / 1300
    if (age < 0 || age > 1) continue
    const p = overWater(w, h, born)
    const size = 2.1 * (1 - born / 3)
    g.globalAlpha = fade * Math.sin(Math.PI * age)
    g.fillStyle = i % 3 ? '#ffe697' : '#fffcef'
    g.shadowBlur = 5
    g.shadowColor = '#ffcb57'
    g.beginPath()
    g.arc(p.x + age * 15 * Math.sin(17 * i), p.y + age * (19 + 16 * Math.cos(12 * i)), size, 0, Math.PI * 2)
    g.fill()
  }
  g.restore()
}

export function launch(
  target: HTMLCanvasElement,
  front: HTMLCanvasElement,
  back: HTMLCanvasElement,
  source: Frame,
) {
  const g = target.getContext('2d')
  if (!g) throw Error('flight')
  let w = 0,
    h = 0
  function size() {
    w = target.clientWidth
    h = target.clientHeight
    const resolution = Math.min(2, devicePixelRatio, Math.sqrt(2400000 / Math.max(w * h, 1)))
    target.width = Math.round(w * resolution)
    target.height = Math.round(h * resolution)
    g!.setTransform(resolution, 0, 0, resolution, 0, 0)
  }
  size()
  return function render(ms: number) {
    if (target.clientWidth !== w || target.clientHeight !== h) size()
    g!.clearRect(0, 0, w, h)
    fly(g!, w, h, source, front, back, ms)
  }
}

// The live scene and the two movie framings share the exact same paper
// hinges and trajectory. The compositor already has the sea beneath it.
export function fly(
  g: Pen,
  w: number,
  h: number,
  source: Frame,
  front: HTMLCanvasElement,
  back: HTMLCanvasElement,
  ms: number,
) {
  const view = camera(w, h, source, ms)
  const time = ms - endOfFlight
  if (view.t > 0 && view.t < 1) wake(g, w, h, view.t)
  if (time >= -180 && time <= 710) {
    const where = overWater(w, h, 1)
    const s = Math.sin(((time + 180) / 890) * Math.PI)
    const r = Math.min(w, h) * 0.22
    g.save()
    g.translate(where.x, where.y)
    const sun = g.createRadialGradient(0, 0, 1, 0, 0, r)
    sun.addColorStop(0, '#fffde5')
    sun.addColorStop(0.4, '#ffd2869c')
    sun.addColorStop(1, '#ffe6c700')
    g.fillStyle = sun
    g.globalAlpha = s
    g.fillRect(-r, -r, r * 2, r * 2)
    g.restore()
  }
  if (view.scale < 0.004) return
  wings(g, view, front, back, ms)
}
