// Weight broad highlights more than a stray glint. A single meter reading for
// the whole photograph would miss a bright window behind a few white strokes.
const W = 64,
  H = 40

export function highlightLevel(pixels: Uint8ClampedArray, ink = false) {
  let sum = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const light = pixels[i] * 0.213 + pixels[i + 1] * 0.715 + pixels[i + 2] * 0.072
    const bright = Math.min(1, Math.max(0, (light - 122) / 108))
    const sq = bright * bright
    sum += ink ? sq * sq * sq : sq
  }
  const avg = pixels.length ? (4 * sum) / pixels.length : 0
  // The finer strokes need a little more hold around a patch of pale sky,
  // even when that sky only falls behind the last character.
  return ink ? Math.min(1, 1.29 * avg ** (1 / 6)) : Math.sqrt(avg)
}

// Convert the visible object-fit: cover crop back to source coordinates.
// All cover compositions in style.css use percentage object positions.
export function coverCrop(w: number, h: number, ratio: number, x: number, y: number) {
  const width = Math.min(w, h * ratio)
  const height = Math.min(h, w / ratio)
  return { left: (w - width) * x, top: (h - height) * y, width, height }
}

// naturalWidth may be density-corrected by srcset, while a drawImage
// source rectangle addresses the original bitmap. Map the whole bitmap
// into a clipped destination so the meter, iris and reflected light keep
// sampling the same crop, regardless of candidate or device pixel ratio.
export function drawCrop(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const scaleX = width / sw,
    scaleY = height / sh
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, width, height)
  ctx.clip()
  ctx.drawImage(
    image,
    x - sx * scaleX,
    y - sy * scaleY,
    image.naturalWidth * scaleX,
    image.naturalHeight * scaleY,
  )
  ctx.restore()
}

// Read overlapping windows of the same 64-column contact print. A bright
// umbrella can sit behind just one link. Disregard a solitary sparkle, then
// estimate how much ink the existing top or bottom vignette still needs.
export function edgeStops(pixels: Uint8ClampedArray, vignette: number) {
  const stops: number[] = []
  for (let x = 0; x <= W; x += 4) {
    let highest = 0,
      second = 0
    for (let row = 0; row < pixels.length; row += W * 4) {
      for (let col = Math.max(0, x - 4); col < Math.min(W, x + 4); col++) {
        const i = row + 4 * col
        const value = pixels[i] * 0.213 + pixels[i + 1] * 0.715 + pixels[i + 2] * 0.072
        if (value >= highest) {
          second = highest
          highest = value
        } else if (value > second) second = value
      }
    }
    const level = second + (highest - second) * 0.25
    const target = 1 - 82 / Math.max(1, level - 22)
    stops.push(Math.max(0, Math.min(0.61, (target - vignette) / (1 - vignette))))
  }
  return stops
}

function tint(stops: number[]) {
  return stops.some(Boolean)
    ? 'linear-gradient(90deg,' + stops.map((t) => 'rgb(8 23 34 / ' + t.toFixed(2) + ')').join(',') + ')'
    : 'none'
}

export function meterCover(hero: HTMLElement, image: HTMLImageElement) {
  const title = hero.querySelector<HTMLElement>('.mast')
  if (!title || !image.naturalWidth || !hero.offsetWidth) return
  const { offsetWidth: w, offsetHeight: h } = hero
  const [x, y] = getComputedStyle(image)
    .objectPosition.split(' ')
    .map((p) => parseFloat(p) / 100)
  const crop = coverCrop(image.naturalWidth, image.naturalHeight, w / h, x, y)
  // Never fetch another image for analysis. Read just 2560 downsampled
  // pixels once per composition and retain only the lighting levels.
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  // Return the same title bounds to the motion layer. Reading them again
  // after writing the light variables would trigger a second style pass.
  const rect = title.getBoundingClientRect()
  if (!ctx) return rect
  const pane = image.closest('picture')?.parentElement
  try {
    drawCrop(ctx, image, crop.left, crop.top, crop.width, crop.height, 0, 0, W, H)
    const layer = title.parentElement!.getBoundingClientRect()
    const left = Math.floor((W * (rect.left - layer.left)) / layer.width)
    const top = Math.floor((H * (rect.top - layer.top)) / layer.height)
    const right = Math.ceil((W * (rect.right - layer.left)) / layer.width)
    const bottom = Math.ceil((H * (rect.bottom - layer.top)) / layer.height)
    const behind = ctx.getImageData(left, top, right - left, bottom - top).data
    const atTitle = highlightLevel(behind, !pane?.dataset.field)
    hero.style.setProperty('--title-light', atTitle.toFixed(3))
    const sky = ctx.getImageData(0, 0, W, 6).data
    const edge = ctx.getImageData(0, H - 8, W, 8).data
    const a = highlightLevel(sky),
      b = highlightLevel(edge)
    hero.style.setProperty('--sky-light', a.toFixed(3))
    hero.style.setProperty('--edge-light', b.toFixed(3))
    // The reflective margins have their own light. A full-bleed print
    // carries its correction on the same layer, including mid-dissolve.
    if (pane) {
      const full = !pane.dataset.field
      const top = full ? tint(edgeStops(sky, 0.12 + a * 0.26)) : 'none'
      const low = full ? tint(edgeStops(edge, 0.25 + b * 0.26)) : 'none'
      pane.style.setProperty('--cast-top', top)
      pane.style.setProperty('--cast-low', low)
      pane.toggleAttribute('data-shade', top !== 'none' || low !== 'none')
    }
  } catch {
    // A third-party host may allow display, but not canvas access.
    for (const part of ['title', 'sky', 'edge']) hero.style.removeProperty('--' + part + '-light')
    pane?.removeAttribute('data-shade')
  }
  return rect
}
