import { dispose, surface } from './prints'

function random(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

// A fixed sunroom. The leaf penumbra, the paper grain and the window
// move at different depths. Generate them once at the output aspect.
export function sunroom(w: number, h: number) {
  const s = Math.min(w, h)
  const sheet = surface(w, h, true)
  const paper = sheet.canvas
  const grain = random(253)
  const gradient = sheet.createLinearGradient(0, 0, w * 0.82, h)
  gradient.addColorStop(0, '#bbaa88')
  gradient.addColorStop(0.28, '#e9d5ae')
  gradient.addColorStop(0.55, '#f7e8c8')
  gradient.addColorStop(0.88, '#deccaa')
  gradient.addColorStop(1, '#c8b59a')
  sheet.fillStyle = gradient
  sheet.fillRect(0, 0, w, h)
  sheet.lineWidth = 0.54
  for (let i = 0; i < w * h * 0.032; i++) {
    sheet.strokeStyle = grain() > 0.46 ? '#80522f25' : '#fffbde59'
    const u = grain() * w,
      v = grain() * h
    sheet.beginPath()
    sheet.moveTo(u, v)
    sheet.lineTo(u + grain() * 4 - 1, v + grain() * 1.5 - 0.65)
    sheet.stroke()
  }
  const glass = sheet.createLinearGradient(0.04 * w, 0, 0.96 * w, h * 0.57)
  const shade = '#343e4d36',
    gold = '#ffecd211'
  for (const [at, ink] of [
    [0, shade],
    [0.047, shade],
    [0.088, gold],
    [0.256, gold],
    [0.28, shade],
    [0.339, shade],
    [0.366, gold],
    [0.84, gold],
    [0.868, shade],
    [0.926, shade],
    [0.991, gold],
  ] as const)
    glass.addColorStop(at, ink)
  sheet.fillStyle = glass
  sheet.fillRect(0, 0, w, h)

  // The tree must cast its shadow in exactly the same place on the
  // monitor and in the finished movie, regardless of the grain count.
  const roll = random(6371)
  const size = 320 / s
  const leaves = surface(Math.ceil(w * 1.24 * size), Math.ceil(h * 1.24 * size))
  const width = leaves.canvas.width,
    height = leaves.canvas.height
  leaves.fillStyle = leaves.strokeStyle = '#1a3531'
  leaves.lineCap = 'round'
  function twig(x: number, y: number, length: number, angle: number, d: number) {
    const X = x + length * Math.cos(angle),
      Y = y + length * Math.sin(angle)
    leaves.beginPath()
    leaves.moveTo(x, y)
    leaves.quadraticCurveTo((x + X) * 0.5 + length * 0.12, (y + Y) * 0.5, X, Y)
    leaves.lineWidth = 0.9 + d * 0.81
    leaves.stroke()
    if (!d) {
      for (let i = 0; i < 4; i++) {
        const a = angle + roll() * 3.25 - 1.6,
          l = 13 + roll() * 22
        leaves.save()
        leaves.translate(X, Y)
        leaves.rotate(a)
        leaves.beginPath()
        leaves.moveTo(0, 0)
        leaves.bezierCurveTo(0.38 * l, -0.47 * l, 0.65 * l, -0.27 * l, l, 0)
        leaves.bezierCurveTo(0.55 * l, 0.31 * l, 0.32 * l, 0.38 * l, 0, 0)
        leaves.fill()
        leaves.restore()
      }
    } else {
      twig(X, Y, length * (0.59 + roll() * 0.24), angle - 0.23 - roll() * 0.74, d - 1)
      twig(X, Y, length * (0.64 + roll() * 0.15), angle + 0.19 + roll() * 0.64, d - 1)
    }
  }
  twig(0, 0, 92, 0.76, 4)
  twig(width + 42, height + 28, 100, -2.63, 4)
  twig(width - 22, -18, 66, 2.56, 3)
  twig(-24, height - 35, 58, -0.79, 3)
  const down = surface(Math.ceil(width / 4), Math.ceil(height / 4))
  down.imageSmoothingQuality = 'high'
  down.drawImage(leaves.canvas, 0, 0, down.canvas.width, down.canvas.height)
  const haze = surface(width, height)
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      haze.globalAlpha = 0.073 / (1 + Math.abs(i * j) * 0.37)
      haze.drawImage(down.canvas, i * 2, j * 2, width, height)
    }
  }
  dispose(leaves.canvas)
  dispose(down.canvas)
  return {
    paper,
    canopy(ctx: CanvasRenderingContext2D, phase: number, density: number) {
      ctx.save()
      ctx.translate(w * 0.45, h * 0.48)
      ctx.rotate(0.021 * Math.sin(phase * 2) + 0.008 * Math.sin(phase * 7))
      ctx.globalAlpha = density
      ctx.drawImage(
        haze.canvas,
        -w * 0.57 + s * 0.026 * Math.cos(phase * 3),
        -h * 0.6 + s * 0.015 * Math.sin(phase * 4),
        w * 1.24,
        h * 1.24,
      )
      ctx.restore()
    },
    close() {
      dispose(haze.canvas)
      dispose(paper)
    },
  }
}

export function motes(ctx: CanvasRenderingContext2D, w: number, h: number, phase: number) {
  const s = Math.min(w, h)
  ctx.fillStyle = '#fff6d3'
  for (let i = 0; i < 38; i++) {
    const a = phase * (1 + (i % 2)) + 13.32 * i
    const x = w * ((0.17342 * i + 0.18) % 1) + s * 0.055 * Math.cos(a)
    const y = h * ((i * 0.537 + 0.23) % 1) + s * 0.08 * Math.sin(phase + i * 7.2)
    ctx.globalAlpha = 0.39 * (0.5 + 0.5 * Math.sin(a * 2))
    ctx.beginPath()
    ctx.arc(x, y, s * (0.00078 + 0.00063 * (i % 4)), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}
