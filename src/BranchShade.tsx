import { memo } from 'react'

// Sketch a branch once, then move the penumbra with a transform. The shadow
// can be much larger than its source without a live, full-window blur filter.
let shade: string | undefined
function draw() {
  const art = document.createElement('canvas')
  art.width = 840
  art.height = 780
  const ctx = art.getContext('2d')!
  let state = 138
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647
  function leaf(x: number, y: number, angle: number) {
    const w = 8 + rand() * 13,
      h = 30 + rand() * 60
    ctx.save()
    ctx.globalAlpha = 0.42 + rand() * 0.51
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(w, -h * 0.21, w, -h * 0.74, 0, -h)
    ctx.bezierCurveTo(-w, -h * 0.8, -w, -h * 0.28, 0, 0)
    ctx.fill()
    ctx.restore()
  }
  function branch(x: number, y: number, len: number, a: number, depth: number) {
    const u = x + len * Math.sin(a),
      v = y - len * Math.cos(a)
    const bend = (rand() - 0.5) * len * 0.46
    ctx.lineWidth = 0.55 + 1.6 ** depth
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo((u + x) / 2 + bend, (v + y) / 2, u, v)
    ctx.stroke()
    if (depth > 0) {
      branch(u, v, len * (0.65 + rand() * 0.21), a - 0.22 - rand() * 0.68, depth - 1)
      branch(u, v, len * (0.69 + rand() * 0.19), a + 0.17 + rand() * 0.68, depth - 1)
    }
    if (depth <= 2)
      for (let n = 0; n < (depth === 0 ? 4 : 2); n++) {
        const t = rand()
        leaf(u + t * (x - u), v + t * (y - v), a + (n % 2 === 0 ? 1 : -1) * rand() * 1.82)
      }
  }
  branch(-65, 795, 216, 0.66, 5)
  branch(-155, 309, 172, 1.36, 5)
  const result = document.createElement('canvas')
  result.width = 420
  result.height = 390
  const out = result.getContext('2d')!
  if (typeof out.filter === 'string') {
    out.filter = 'blur(4px)'
    out.drawImage(art, 0, 0, result.width, result.height)
  } else {
    // WebKit without canvas filters can still cast a soft shadow. Place
    // the ink outside the canvas so only its blurred silhouette remains.
    out.save()
    out.shadowColor = '#000'
    out.shadowBlur = 8
    out.shadowOffsetX = result.width
    out.drawImage(art, -result.width, 0, result.width, result.height)
    out.restore()
  }
  out.globalCompositeOperation = 'destination-in'
  const fade = out.createRadialGradient(0, 165, 134, 0, 165, 392)
  fade.addColorStop(0, '#000')
  fade.addColorStop(1, 'transparent')
  out.fillStyle = fade
  out.fillRect(0, 0, 420, 390)
  return result.toDataURL()
}
export const BranchShade = memo(function BranchShade() {
  shade ??= draw()
  return <img src={shade} draggable={false} alt="" aria-hidden className="branch-shade" />
})
