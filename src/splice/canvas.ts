import { place, type Shot } from './timeline'

type Context = CanvasRenderingContext2D
type Area = ReturnType<typeof place>
function buffer(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error('请尝试小尺寸画面。')
  return ctx
}

// Mix entire, opaque compositions. WebKit cannot consistently apply partial
// alpha to a video frame, and a portrait shot includes its own changing matte.
export function projection(out: Context) {
  const { width, height } = out.canvas
  const glow = buffer(8, 8)
  let incoming: Context | undefined
  const shade = out.createLinearGradient(0, 0, 0, height)
  shade.addColorStop(0, 'rgba(48,39,31,.25)')
  shade.addColorStop(1, 'rgba(26,22,21,.55)')

  function begin(shot: Shot, second = false, move = 0) {
    const ctx = second ? (incoming ??= buffer(width, height)) : out
    const area = place(shot, out.canvas, move)
    if (shot.still) ctx.imageSmoothingQuality = 'high'
    else ctx.imageSmoothingQuality = 'low'
    ctx.fillStyle = '#252425'
    ctx.fillRect(0, 0, width, height)
    return { ctx, area }
  }
  function finish({ ctx, area: [x, y, w, h] }: { ctx: Context; area: Area }, alpha = 1) {
    // Soft side light is made from this very frame. Excluded parts of
    // the recording (and the tray thumbnail) must never enter the file.
    if (x > 0.01 || y > 0.01) {
      glow.drawImage(ctx.canvas, x, y, w, h, 0, 0, 8, 8)
      ctx.save()
      ctx.beginPath()
      // An inset print can have all four edges visible at once.
      if (x > 0.01) {
        ctx.rect(0, 0, Math.ceil(x), height)
        ctx.rect(Math.floor(x + w), 0, Math.ceil(width - w - x), height)
      }
      if (y > 0.01) {
        ctx.rect(0, 0, width, Math.ceil(y))
        ctx.rect(0, Math.floor(y + h), width, Math.ceil(height - h - y))
      }
      ctx.clip()
      ctx.imageSmoothingQuality = 'low'
      ctx.drawImage(glow.canvas, 0, 0, width, height)
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, width, height)
      ctx.restore()
    }
    if (ctx.isContextLost?.() || glow.isContextLost?.()) throw Error('绘图空间不足，请尝试小尺寸。')
    if (ctx !== out) {
      out.save()
      out.globalAlpha = alpha
      out.drawImage(ctx.canvas, 0, 0)
      out.restore()
    }
  }
  function close() {
    glow.canvas.width = glow.canvas.height = 0
    if (incoming) incoming.canvas.width = incoming.canvas.height = 0
    incoming = undefined
  }
  return { begin, finish, close }
}
export type Layer = ReturnType<ReturnType<typeof projection>['begin']>
// A memory-constrained phone can evict a working surface between
// preview and export. Stop the cut instead of encoding an empty frame.
export function drawPhoto(image: HTMLCanvasElement, layer: Layer) {
  const source = image.getContext('2d')
  if (!source || !image.width || !image.height || source.isContextLost?.())
    throw Error('照片暂时无法绘制，请重新选片。')
  layer.ctx.drawImage(image, ...layer.area)
}
