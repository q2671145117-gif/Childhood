import { dispose, surface } from './prints'
import { ease, gate, hold, project, type Print, type Settings } from './sequence'
import { reel } from './reel'
import { sunroom, motes } from './sun'

type Pen = CanvasRenderingContext2D
type Room = ReturnType<typeof sunroom>

function windowPrint(ctx: Pen, print: Print, i: number, t: number, w: number, h: number) {
  const { image, focus } = print
  const pose = gate(w, h, image.width / image.height, focus, t, i % 2 === 1)
  ctx.drawImage(image, pose.x, pose.y, pose.w, pose.h)
}

// Full image, whatever the orientation. Only the reflected edge colours
// spread past the frame, on a separate low-frequency plane.
function halo(ctx: Pen, print: Print, i: number, t: number, w: number, h: number) {
  const { image, light } = print
  const width = image.width,
    height = image.height
  const v = ease(i % 2 ? 1 - t : t)
  const match = Math.min(w / width, h / height)
  const field = Math.max(w / width, h / height) * 1.1
  const fx = width * field,
    fy = height * field
  ctx.save()
  ctx.drawImage(light, (w - fx) * (0.36 + v * 0.28), (h - fy) * 0.5, fx, fy)
  const tint = ctx.createLinearGradient(0, 0, 0, h)
  tint.addColorStop(0, '#11272f5c')
  tint.addColorStop(0.38, '#1731313d')
  tint.addColorStop(1, '#0f1e26a1')
  ctx.fillStyle = tint
  ctx.fillRect(0, 0, w, h)
  const a = 0.94 + 0.06 * v,
    x = width * match * a,
    y = height * match * a
  const left = (w - x) * 0.5,
    top = (h - y) * 0.5
  const s = Math.min(w, h)
  const blur = s * 0.066
  shadow(ctx, left, top, x, y, blur, 0.24)
  ctx.drawImage(image, left, top, x, y)
  ctx.restore()
}

// Concentric penumbra costs a handful of fills and is independent of
// GPU-specific shadow filters. It never touches the original bitmap.
function shadow(ctx: Pen, x: number, y: number, w: number, h: number, r: number, strength: number) {
  const alpha = ctx.globalAlpha
  ctx.fillStyle = '#231b13'
  for (let i = 1; i <= 14; i++) {
    const z = i / 14
    const b = r * z * z
    ctx.globalAlpha = (alpha * strength * (1 - 0.6 * z)) / 10
    ctx.fillRect(x - b, y - b * 0.56 + r * 0.09, w + 2 * b, h + 2 * b)
  }
  ctx.globalAlpha = alpha
}

function paper(
  ctx: Pen,
  print: Print,
  i: number,
  move: number,
  w: number,
  h: number,
  drop: number,
  leave: number,
) {
  const s = Math.min(w, h)
  const { image } = print
  const t = ease(move)
  const scale = Math.min((0.97 * w - 0.125 * s) / image.width, (0.97 * h - 0.19 * s) / image.height)
  const mw = image.width * scale,
    mh = image.height * scale
  const pad = 0.028 * s,
    lip = 0.058 * s
  const a = mw + 2 * pad,
    b = mh + pad + lip
  ctx.save()
  // Begin with the entire rotated corner and its penumbra outside the
  // aperture, even with a wide print on a vertical stage.
  ctx.translate(
    w * 0.5 + drop * (w + s * 0.11 + b * 0.13) - leave * w * 0.11,
    h * 0.5 + drop * h * 0.18 - leave * h * 0.027,
  )
  ctx.rotate((i % 2 ? 0.051 : -0.047) + 0.045 * (t - 0.5) + drop * 0.21 - leave * 0.13)
  const zoom = 0.968 + 0.047 * t + 0.065 * drop - 0.077 * leave
  ctx.scale(zoom, zoom)
  ctx.translate(-a * 0.5, -b * 0.5)
  shadow(ctx, 0, 0, a, b, s * (0.036 + 0.055 * drop), 0.42)
  shadow(ctx, 0, 0, a, b, s * 0.005, 0.31)
  const ivory = ctx.createLinearGradient(0, 0, a * 0.5, b)
  ivory.addColorStop(0, '#fdfbf2')
  ivory.addColorStop(0.5, '#fffdf8')
  ivory.addColorStop(1, '#efe5d5')
  ctx.fillStyle = ivory
  ctx.fillRect(0, 0, a, b)
  ctx.lineWidth = 1.4
  ctx.strokeStyle = '#fffef8a8'
  ctx.strokeRect(0, 0, a, b)
  ctx.drawImage(image, pad, pad, mw, mh)
  ctx.strokeStyle = '#3c301632'
  ctx.strokeRect(pad, pad, mw, mh)
  // A short, torn piece of translucent tape rides on the upper edge.
  ctx.translate(a * (i % 2 ? 0.28 : 0.7), 0.004 * s)
  ctx.rotate(i % 2 ? -0.09 : 0.078)
  const tape = Math.min(a * 0.4, s * 0.19)
  ctx.fillStyle = '#edcf8d99'
  ctx.beginPath()
  ctx.moveTo(-tape * 0.5, -s * 0.018)
  for (let j = 0; j <= 9; j++) ctx.lineTo(tape * (0.5 + 0.016 * Math.sin(j * 8)), -s * 0.018 + j * s * 0.004)
  for (let j = 0; j <= 9; j++) ctx.lineTo(-tape * (0.5 + 0.01 * Math.sin(j * 5)), s * 0.018 - j * s * 0.004)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

// Preview and encoding use the same frame function with no dependence on
// wall time, history, playback rate or the number of preceding frames.
export function painter(ctx: Pen) {
  const { width: w, height: h } = ctx.canvas
  let room: Room | undefined
  let layer: Pen | undefined
  return {
    draw(prints: readonly Print[], settings: Settings, at: number) {
      if (!prints.length) return
      const { seconds, style } = settings
      const timing = project(prints.length, seconds, at)
      if (style === 'reel') return reel(ctx, prints, timing, w, h)
      const { loop, front, next, mix, move, enter } = timing
      const phase = 2 * Math.PI * loop
      ctx.globalAlpha = 1
      if (style === 'paper') {
        room ??= sunroom(w, h)
        ctx.drawImage(room.paper, 0, 0)
        room.canopy(ctx, phase, 0.52)
        if (mix === 0) paper(ctx, prints[front], front, move, w, h, 0, 0)
        else {
          layer ??= surface(w, h)
          layer.clearRect(0, 0, w, h)
          paper(layer, prints[front], front, move, w, h, 0, mix)
          ctx.globalAlpha = 1 - ease(hold((mix - 0.28) / 0.72))
          ctx.drawImage(layer.canvas, 0, 0)
          ctx.globalAlpha = 1
          paper(ctx, prints[next], next, enter, w, h, (1 - mix) ** 1.7, 0)
        }
        room.canopy(ctx, phase, 0.13)
        motes(ctx, w, h, phase)
        return
      }
      const paint = style === 'halo' ? halo : windowPrint
      paint(ctx, prints[front], front, move, w, h)
      if (mix > 0) {
        ctx.globalAlpha = mix
        if (style === 'window') paint(ctx, prints[next], next, enter, w, h)
        else {
          layer ??= surface(w, h)
          paint(layer, prints[next], next, enter, w, h)
          ctx.drawImage(layer.canvas, 0, 0)
        }
        ctx.globalAlpha = 1
      }
    },
    close() {
      if (layer) dispose(layer.canvas)
      room?.close()
    },
  }
}
