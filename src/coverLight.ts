// Weight broad highlights more than a stray glint. A single meter reading for
// the whole photograph would miss a bright window behind a few white strokes.
export function highlightLevel(pixels: Uint8ClampedArray) {
  let sum = 0
  for (let i = 0; i < pixels.length; i += 4) {
    const light = pixels[i] * 0.213 + pixels[i + 1] * 0.715 + pixels[i + 2] * 0.072
    const bright = Math.min(1, Math.max(0, (light - 122) / 108))
    sum += bright * bright
  }
  return pixels.length ? Math.sqrt((4 * sum) / pixels.length) : 0
}

// Convert the visible object-fit: cover crop back to source coordinates.
// All cover compositions in style.css use percentage object positions.
export function coverCrop(w: number, h: number, ratio: number, x: number, y: number) {
  const width = Math.min(w, h * ratio)
  const height = Math.min(h, w / ratio)
  return { left: (w - width) * x, top: (h - height) * y, width, height }
}

export function meterCover(hero: HTMLElement, image: HTMLImageElement) {
  const title = hero.querySelector<HTMLElement>('.mast')
  if (!title || !image.naturalWidth || !hero.offsetWidth) return
  const { offsetWidth: w, offsetHeight: h } = hero
  const [x, y] = getComputedStyle(image)
    .objectPosition.split(' ')
    .map((p) => parseFloat(p) / 100)
  const crop = coverCrop(image.naturalWidth, image.naturalHeight, w / h, x, y)
  // Never fetch another image for analysis. Read just 640 downsampled pixels
  // from the decoded cover, once per composition, and keep only three numbers.
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 20
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  // Return the same title bounds to the motion layer. Reading them again
  // after writing the light variables would trigger a second style pass.
  const rect = title.getBoundingClientRect()
  if (!ctx) return rect
  try {
    ctx.drawImage(image, crop.left, crop.top, crop.width, crop.height, 0, 0, 32, 20)
    const sample = (x: number, y: number, width: number, height: number) =>
      highlightLevel(ctx.getImageData(x, y, width, height).data).toFixed(3)
    const layer = title.parentElement!.getBoundingClientRect()
    const atTitle = sample(
      (32 * (rect.left - layer.left)) / layer.width,
      (20 * (rect.top - layer.top)) / layer.height,
      Math.ceil((32 * rect.width) / layer.width),
      Math.ceil((20 * rect.height) / layer.height),
    )
    hero.style.setProperty('--title-light', atTitle)
    hero.style.setProperty('--sky-light', sample(0, 0, 32, 3))
    hero.style.setProperty('--edge-light', sample(0, 16, 32, 4))
  } catch {
    // A third-party host may allow display, but not canvas access.
    for (const part of ['title', 'sky', 'edge']) hero.style.removeProperty('--' + part + '-light')
  }
  return rect
}
