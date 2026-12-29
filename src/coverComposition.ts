import { drawCrop } from './coverLight.ts'

// The camera looks at light and colour only. There is no subject or identity
// detection. All coordinates are fractions of either the source or its frame.
type Box = { x: number; y: number; w: number; h: number }
export type Framing = {
  cropX: number
  cropY: number
  left: number
  middle: number
  width: number
  field?: 'side' | 'high'
  extent?: number
}

function texture(rgb: Uint8ClampedArray, w: number, h: number) {
  const Y = new Float32Array(w * h)
  const detail = new Float32Array(w * h)
  const attention = new Float32Array(w * h)
  const warmth = new Float32Array(w * h)
  let meanRed = 0,
    meanBlue = 0,
    meanLight = 0
  for (let i = 0; i < Y.length; i++) {
    const k = i * 4
    Y[i] = (rgb[k] * 0.21 + rgb[k + 1] * 0.72 + rgb[k + 2] * 0.07) / 255
    meanRed += rgb[k] / 255 - Y[i]
    meanBlue += rgb[k + 2] / 255 - Y[i]
    meanLight += Y[i]
  }
  meanRed /= Y.length
  meanBlue /= Y.length
  meanLight /= Y.length
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const contrast = (r: number) => {
        const a = Y[x > r ? i - r : i],
          b = Y[x + r < w ? i + r : i]
        const c = Y[y > r ? i - w * r : i],
          d = Y[y + r < h ? i + w * r : i]
        return Math.abs(a - b) + Math.abs(c - d) + 0.4 * Math.abs(4 * Y[i] - a - b - c - d)
      }
      detail[i] = Math.min(1, contrast(1) * 0.96 + contrast(3) * 0.48)
      const red = rgb[i * 4] / 255 - Y[i] - meanRed,
        blue = rgb[i * 4 + 2] / 255 - Y[i] - meanBlue
      const color = Math.sqrt(red * red + blue * blue)
      attention[i] = detail[i] * 0.79 + Math.abs(Y[i] - meanLight) * 0.45 + color * 1.45
      // A swathe of warm colour advances even when it has little texture.
      // Bright fine lines (fences, branches) can otherwise pull a vertical
      // crop away from the foreground and attract ink over the foreground.
      const r = rgb[4 * i],
        g = rgb[4 * i + 1],
        b = rgb[4 * i + 2]
      warmth[i] =
        Math.max(0, Math.min(1, (r - g - 6) / 36, (r - b - 10) / 48)) *
        Math.min(1, Y[i] * 3.5, (1 - Y[i]) * 4)
    }
  }
  // Estimate detail likely to survive the crop, and the legibility of
  // warm white ink at each possible position.
  function look({ x, y, w: dx, h: dy }: Box) {
    const left = Math.max(0, Math.floor(x * w)),
      right = Math.min(w, Math.ceil((x + dx) * w))
    const first = Math.max(0, Math.floor(y * h)),
      last = Math.min(h, Math.ceil((y + dy) * h))
    let sum = 0,
      sum2 = 0,
      contrast = 0,
      point = 0,
      warm = 0
    const n = Math.max((last - first) * (right - left), 1)
    for (let j = first; j < last; j++) {
      for (let i = left; i < right; i++) {
        const k = j * w + i
        sum += Y[k]
        sum2 += Y[k] * Y[k]
        contrast += detail[k]
        point += attention[k]
        warm += warmth[k]
      }
    }
    const avg = sum / n
    return {
      weight: point / n,
      average: avg,
      variation: Math.sqrt(Math.max(0, sum2 / n - avg * avg)),
      detail: contrast / n,
      warmth: warm / n,
    }
  }
  let sum = 0,
    cx = 0,
    cy = 0,
    foreground = 0,
    fx = 0
  for (let i = 0; i < attention.length; i++) {
    const importance = attention[i] ** 2.35
    sum += importance
    cx += ((i % w) + 0.5) * importance
    cy += (Math.floor(i / w) + 0.5) * importance
    const u = ((i % w) + 0.5) / w
    const v = (Math.floor(i / w) + 0.5) / h
    const strength = warmth[i] ** 2 * Math.min(1, u * 6, (1 - u) * 6, v * 5, (1 - v) * 3)
    foreground += strength
    fx += u * strength
  }
  const focal = sum ? cx / sum / w : 0.5
  const blend = Math.min(0.76, foreground / (w * h * 0.065))
  return {
    look,
    x: foreground ? focal + (fx / foreground - focal) * blend : focal,
    y: sum ? cy / sum / h : 0.5,
  }
}

function box({ x, y, w, h }: Box, left: number, top: number, width: number, height: number): Box {
  return { x: x + left * w, y: y + top * h, w: width * w, h: height * h }
}

export function composeCover(
  rgb: Uint8ClampedArray,
  cols: number,
  rows: number,
  ratio: number,
  frame: number,
): Framing {
  const { look, x, y } = texture(rgb, cols, rows)
  const narrow = frame <= 1
  const width = narrow ? Math.min(0.668, 0.442 / frame) : Math.min(0.568 / frame, 0.353)
  const height = width * 0.461 * frame
  // An extreme crop would remove much of a landscape on a phone or of a
  // vertical print on a laptop. Let the light at the edge bleed into the
  // remaining negative space, keeping the lettering clear of the print.
  const high = frame / ratio < 0.61 && frame < 0.93
  const side = ratio / frame < 0.67 && frame > 1.05
  const extent = high
    ? Math.max(0.605, Math.min(0.702, 0.495 + (0.45 * frame) / ratio))
    : side
      ? Math.max(0.47, Math.min(0.65, (ratio / frame) * 1.4))
      : 1
  const shot = high ? frame / extent : side ? frame * extent : frame
  const sizeX = Math.min(1, shot / ratio),
    sizeY = Math.min(1, ratio / shot)
  const cx = Math.min(0.84, Math.max(0.16, 0.5 + (x - 0.5) / Math.max(0.35, 1 - sizeX)))
  const cy = Math.min(0.65, Math.max(0.2, 0.4 + (y - 0.5) / Math.max(0.45, 1 - sizeY)))
  const edge = narrow ? 0.077 : 0.094
  const levels = narrow ? [0.266, 0.685, 0.346, 0.61] : [0.482, 0.62, 0.355]
  const sides = narrow ? [(1 - width) / 2, edge, 1 - edge - width] : [edge, 1 - edge - width]
  // Prefer a stable composition. Small differences should not cause the
  // lettering to constantly switch sides as similarly lit prints go by.
  let best = -Infinity
  let framing: Framing = { width, left: edge, middle: levels[0], cropX: 0.59, cropY: 0.44 }
  const steps = sizeX < 0.95 || sizeY < 0.95 ? 9 : 1
  for (let i = 0; i < steps; i++) {
    const cropX = sizeX < 0.95 ? 0.1 + i * 0.1 : 0.59
    const cropY = sizeY < 0.95 ? 0.13 + i * 0.077 : 0.44
    const slice = { x: (1 - sizeX) * cropX, y: (1 - sizeY) * cropY, w: sizeX, h: sizeY }
    const center = look(box(slice, 0.14, 0.12, 0.72, 0.69))
    const core = look(box(slice, 0.26, 0.23, 0.48, 0.45))
    const whole = look(slice)
    const bias = Math.abs(cropX - cx) + Math.abs(cropY - cy)
    const material =
      center.weight * 0.59 +
      core.weight * 0.32 +
      core.warmth * 0.095 +
      whole.weight * 0.25 +
      whole.variation * 0.64 -
      bias * 0.48
    if (material > best) {
      best = material
      framing.cropX = cropX
      framing.cropY = cropY
    }
  }
  if (high) {
    const topWidth = Math.min(width, 0.374 / frame)
    // Avoid pinning a high contrast detail to a cut edge in this wider
    // composition. Leave a little breathing room on both sides.
    framing.cropX = Math.max(0.17, Math.min(0.82, cx * 0.68 + framing.cropX * 0.32))
    return { ...framing, field: 'high', extent, width: topWidth, left: (1 - topWidth) / 2, middle: 0.217 }
  }
  if (side) {
    framing.cropY = 0.45 * framing.cropY + 0.55 * cy
    return {
      ...framing,
      field: 'side',
      extent,
      left: Math.max(0.057, Math.min(0.097, 0.68 - extent * 0.67 - width * 0.55)),
      middle: 0.48,
    }
  }
  const slice = { x: (1 - sizeX) * framing.cropX, y: (1 - sizeY) * framing.cropY, w: sizeX, h: sizeY }
  best = Infinity
  for (let j = 0; j < sides.length; j++) {
    for (let k = 0; k < levels.length; k++) {
      const left = sides[j],
        middle = levels[k]
      const label = look(box(slice, left, middle - height * 0.5, width, height))
      const cost =
        label.detail * 0.46 +
        label.weight * 0.48 +
        label.variation * 0.72 +
        label.warmth * 0.59 +
        Math.max(0, label.warmth - 0.33) * 0.9 +
        Math.max(0, label.average - 0.44) * 0.56 +
        k * 0.044 +
        (narrow ? j * 0.019 : j * 0.16)
      if (cost < best) {
        best = cost
        framing = { ...framing, left, middle }
      }
    }
  }
  return framing
}

// Downsample the image already being displayed. If a third-party image
// cannot be read, leave the normal art direction and the image intact.
export function readComposition(image: HTMLImageElement, frame: number): Framing | undefined {
  if (!image.naturalWidth || !frame) return
  const ratio = image.naturalWidth / image.naturalHeight
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = Math.min(90, Math.max(32, Math.round(64 / ratio)))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return
  try {
    const { width, height } = canvas
    ctx.drawImage(image, 0, 0, width, height)
    return composeCover(ctx.getImageData(0, 0, width, height).data, width, height, ratio, frame)
  } catch {
    return
  }
}

// Only draw diffuse light from the displayed print. This small colour field
// is discarded with its frame and is never read back, saved or transmitted.
export function spillLight(image: HTMLImageElement, plan: Framing) {
  const pane = image.closest('picture')?.parentElement
  const field = pane?.querySelector('canvas')
  if (!pane || !field) return
  if (!plan.field) {
    delete pane.dataset.field
    return
  }
  const ctx = field.getContext('2d')
  if (!ctx || !image.naturalWidth) return
  const { naturalWidth: w, naturalHeight: h } = image
  const high = plan.field === 'high',
    extent = plan.extent!
  const aspect = (pane.clientWidth / pane.clientHeight) * (high ? 1 / extent : extent)
  const width = Math.min(w, h * aspect),
    height = Math.min(h, w / aspect)
  const left = (w - width) * plan.cropX,
    top = (h - height) * plan.cropY
  // Align the reflected light with the cover crop. The outside 10% on each
  // edge bleeds off-screen to avoid a dark halo at the edge of the canvas.
  const W = field.width / 1.2,
    H = field.height / 1.2
  const x = high ? 0.1 : 1.1 - extent,
    y = high ? 0.39 : 0.1
  const dx = high ? 1 : extent,
    dy = high ? extent : 1
  ctx.save()
  ctx.scale(W, H)
  if (high) {
    drawCrop(ctx, image, left, top, width, height * 0.095, 0, 0, 1.2, y + 0.03)
    drawCrop(
      ctx,
      image,
      left,
      top + height * 0.92,
      width,
      height * 0.08,
      0,
      y + dy - 0.03,
      1.2,
      1.23 - y - dy,
    )
    drawCrop(ctx, image, left, top, width, height, 0, y, 1.2, dy)
  } else {
    drawCrop(ctx, image, left, top, width * 0.65, height, 0, 0, x + 0.04, 1.2)
    drawCrop(ctx, image, left, top, width, height, x, 0, dx + 0.1, 1.2)
  }
  ctx.restore()
  pane.dataset.field = plan.field
  pane.style.setProperty('--extent', plan.extent! * 100 + '%')
}
