import { coast, breeze } from './scene'
import { stock, type Picture } from './paper'

export const period = 10000
export const fps = 24

// Recompose the little bay in the original 1,000-unit illustration space.
// Only the painting inside the paper moves. At the two ends of the framing
// slider, the travelling shot goes inland instead of hitting a hard stop.
export function tide(ctx: CanvasRenderingContext2D, picture: Picture, fraction: number) {
  const { art, view, at } = picture
  const { width, height } = stock(view.portrait)
  const phase = 2 * Math.PI * (fraction % 1)
  const side = view.focus < 50 ? 1 : -1
  const middle = Math.min(1, (50 - Math.abs(view.focus - 50)) / 8)
  // Ease through the centre of the view at the cut, without adding
  // a repeated frame or reversing the movement of the birds and wind.
  const glide = (Math.sin(phase) - 0.15 * Math.sin(3 * phase)) / 1.15
  const pan = middle * 5.3 * glide + (1 - middle) * side * 3.2 * (1 - Math.cos(phase))
  const lens = { ...view, focus: view.focus + pan }
  ctx.save()
  ctx.scale(ctx.canvas.width / width, ctx.canvas.height / height)
  ctx.translate(48, 48)
  ctx.beginPath()
  ctx.rect(0, 0, width - 96, height - 192)
  ctx.clip()
  ctx.scale((height - 192) / 1000, (height - 192) / 1000)
  coast(ctx, art, lens, phase)
  breeze(ctx, art, lens, at, phase)
  ctx.restore()
}
