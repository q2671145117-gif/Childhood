import { ease, hold, type Print, type project } from './sequence.ts'

type Pen = CanvasRenderingContext2D
type Time = ReturnType<typeof project>

// Each negative has a different length. The distance between two centres
// includes half of each frame, so the perforations and the prints run as a
// single strip through the gate. On a vertical screen the reel moves upwards.
export function wind(ratios: number[], length: number, time: Time) {
  const sizes = ratios.map((ratio) => hold(0.814 * ratio, 0.36, 0.925 * length) + 0.038)
  const circumference = sizes.reduce((sum, n) => sum + n, 0)
  const pitch = circumference / Math.max(4, Math.round(circumference / 0.081))
  const { front, next, mix, loop } = time
  const step = 0.5 * (sizes[front] + sizes[next])
  // At 24 fps an ordinary crossfade still advances the high contrast
  // holes by several pixels just before the cut. Let the teeth settle
  // during the first and last 16%, matching the centre's velocity at
  // both joins and keeping the central timing unchanged.
  const edge = 0.16
  const settle = (x: number) => {
    const u = x / edge
    return x < edge ? x * u * (2 - u) : x
  }
  const run = mix < 0.5 ? settle(mix) : 1 - settle(1 - mix)
  const travel = ratios.length > 1 ? run * step : 0
  const drift = 0.018 * Math.sin(2 * Math.PI * loop) - 0.01 * Math.sin(4 * Math.PI * loop)
  const center = drift - travel
  const x = center - sizes[front] / 2 - sizes.slice(0, front).reduce((sum, n) => sum + n, 0)
  const phase = (x / pitch - Math.floor(x / pitch)) * pitch
  const views = [{ index: front, x: center, size: sizes[front] }]
  for (const direction of [-1, 1]) {
    let at = front
    let position = center
    while (position * direction < length * 0.55 + 0.11) {
      const k = (at + direction + sizes.length) % sizes.length
      position += (direction * (sizes[at] + sizes[k])) / 2
      if (position * direction - sizes[k] / 2 < length * 0.55 + 0.11)
        views.push({ index: k, x: position, size: sizes[k] })
      at = k
    }
  }
  return { views, pitch, phase }
}

function round(c: Pen, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath()
  c.moveTo(x + r, y)
  c.arcTo(x + w, y, x + w, y + h, r)
  c.arcTo(x + w, y + h, x, y + h, r)
  c.arcTo(x, y + h, x, y, r)
  c.arcTo(x, y, x + w, y, r)
  c.closePath()
}

function counter(c: Pen, size: number, n: number) {
  const start = -size * 0.5 + 0.029
  // Exposed edge markings contain only the position in this cut.
  c.fillStyle = '#f1b365'
  c.save()
  c.translate(start, -0.427)
  c.scale(0.001, 0.001)
  c.font = 'bold 20px monospace'
  c.textBaseline = 'middle'
  c.fillText(String(n + 1).padStart(2, '0'), 0, 0)
  c.beginPath()
  c.moveTo(33, -7)
  c.lineTo(45, 0)
  c.lineTo(33, 7)
  c.fill()
  c.globalAlpha = 0.68
  for (let j = 0; j < 16; j++) {
    if ((11 * j + 3 * n) % 7 > 2) c.fillRect(56 + j * 3, -6, 2, 12)
  }
  c.fillRect(size * 1000 - 160, 0, 98, 1)
  c.restore()
}

export function reel(ctx: Pen, prints: readonly Print[], time: Time, w: number, h: number) {
  const tall = h > w
  const short = Math.min(w, h),
    length = Math.max(w, h) / short
  const { views, pitch, phase } = wind(
    prints.map(({ image }) => (tall ? image.height / image.width : image.width / image.height)),
    length,
    time,
  )
  const t = time.loop * Math.PI * 2
  ctx.save()
  ctx.translate(w / 2, h / 2)
  ctx.rotate((tall ? Math.PI / 2 : 0) - 0.013 + 0.005 * Math.sin(t))
  ctx.scale(short, short)

  // Translucent acetate around the negative. The sprockets see a
  // stationary warm light from the back of the lens.
  const base = ctx.createLinearGradient(0, -0.55, 0, 0.55)
  base.addColorStop(0, '#493125')
  base.addColorStop(0.1, '#221c1b')
  base.addColorStop(0.153, '#19191a')
  base.addColorStop(0.81, '#100f14')
  base.addColorStop(0.93, '#231c19')
  base.addColorStop(1, '#412b1e')
  ctx.fillStyle = base
  ctx.fillRect(-length, -0.65, 2 * length, 1.3)
  const back = ctx.createLinearGradient(-length * 0.52, 0, length * 0.52, 0)
  back.addColorStop(0, '#794c36')
  back.addColorStop(0.13, '#d4915c')
  back.addColorStop(0.45, '#ffe5a8')
  back.addColorStop(0.68, '#ffdda0')
  back.addColorStop(1, '#b36a3f')
  for (const side of [1, -1]) {
    ctx.fillStyle = '#ffcf8b29'
    ctx.fillRect(-length, side * 0.445, 2 * length, 0.0014)
    ctx.fillStyle = '#ffcf8b12'
    ctx.fillRect(-length, side * 0.493, 2 * length, 0.002)
    for (let x = phase - pitch * Math.ceil((0.58 * length) / pitch); x < 0.6 * length; x += pitch) {
      round(ctx, x - 0.02, side * 0.468 - 0.014, 0.04, 0.028, 0.005)
      ctx.fillStyle = back
      ctx.fill()
      ctx.lineWidth = 0.0026
      ctx.strokeStyle = '#090914b8'
      ctx.stroke()
    }
  }

  for (const { index, x, size } of views) {
    const image = prints[index].image
    const maxW = tall ? 0.814 : size - 0.038
    const maxH = tall ? size - 0.038 : 0.814
    const scale = Math.min(maxW / image.width, maxH / image.height)
    const a = scale * image.width,
      b = scale * image.height
    ctx.save()
    ctx.translate(x, 0)
    counter(ctx, size, index)
    if (tall) ctx.rotate(-Math.PI / 2)
    round(ctx, -a / 2, -b / 2, a, b, Math.min(0.008, a / 4, b / 4))
    ctx.clip()
    ctx.drawImage(image, -a / 2, -b / 2, a, b)
    const density = ease(hold((Math.abs(x) / size - 0.09) * 1.24))
    ctx.fillStyle = '#1b0f12'
    ctx.globalAlpha = 0.41 * density
    ctx.fillRect(-a / 2, -b / 2, a, b)
    ctx.restore()
  }

  const glow = ease(Math.sin(time.mix * Math.PI)) * 0.16 + 0.026
  const light = ctx.createRadialGradient(
    -0.45 * length,
    -0.39,
    0,
    -0.46 * length,
    -0.46,
    0.69 + 0.12 * Math.cos(t),
  )
  light.addColorStop(0, '#ffcf79')
  light.addColorStop(0.52, '#ff6937a6')
  light.addColorStop(1, '#fa622700')
  ctx.globalAlpha = glow
  ctx.fillStyle = light
  ctx.fillRect(-length, -0.58, 2 * length, 1.16)
  ctx.restore()
}
