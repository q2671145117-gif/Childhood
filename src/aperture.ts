import { coverCrop, drawCrop } from './coverLight'

// The iris is intentionally out of focus. Only this small projection needs a
// moving mask; both full-resolution photographs are composited by the browser.
export function throwLight(glass: HTMLCanvasElement, image: HTMLImageElement, direction: number) {
  const { clientWidth: w, clientHeight: h } = glass.parentElement!
  const ctx = glass.getContext('2d')
  const ref = document.createElement('canvas')
  const light = ref.getContext('2d')
  if (!w || !h || !ctx || !light || !image.naturalWidth) return
  const W = (glass.width = ref.width = Math.max(1, Math.round((112 * w) / Math.max(w, h))))
  const H = (glass.height = ref.height = Math.max(1, Math.round((112 * h) / Math.max(w, h))))
  const [x, y] = getComputedStyle(image)
    .objectPosition.split(' ')
    .map((v) => parseFloat(v) / 100)
  const pane = image.closest('picture')!.parentElement!
  const ambient = pane.querySelector('canvas')
  const crop = coverCrop(
    image.naturalWidth,
    image.naturalHeight,
    image.clientWidth / image.clientHeight,
    x,
    y,
  )
  const dx = (image.parentElement!.offsetLeft / w) * W,
    dy = (image.parentElement!.offsetTop / h) * H
  const sw = (image.clientWidth / w) * W,
    sh = (image.clientHeight / h) * H
  // Downsample once when the frame changes, never read pixels back. This
  // also works with opaque photos from hosts which do not allow CORS.
  if (pane.hasAttribute('data-field') && ambient) {
    light.drawImage(ambient, -W * 0.1, -H * 0.1, W * 1.2, H * 1.2)
  }
  drawCrop(
    light,
    image,
    crop.left,
    crop.top,
    crop.width,
    crop.height,
    dx - sw * 0.0275,
    dy - sh * 0.0275,
    sw * 1.055,
    sh * 1.055,
  )
  const origin = direction > 0 ? 0.79 : 0.21
  const radius = Math.hypot(W * 0.79, H * 0.5)
  const duration = 1060
  const start = performance.now()
  let raf = 0
  const cancel = () => {
    cancelAnimationFrame(raf)
    glass.hidden = true
    ctx.clearRect(0, 0, W, H)
  }
  function project(now: number) {
    const t = Math.max(0, (now - start) / duration)
    if (t >= 1 || document.hidden || glass.closest('[data-resting]')) return cancel()
    const far = radius * (0.12 + 1.73 * (1 - (1 - t) ** 1.45))
    const iris = ctx!.createRadialGradient(W * origin, H * 0.49, 0, W * origin, H * 0.49, far)
    iris.addColorStop(0, '#ffe8bd')
    iris.addColorStop(0.32, '#ffe8bde8')
    iris.addColorStop(0.57, '#fff2dfa3')
    iris.addColorStop(0.86, '#ffeedc22')
    iris.addColorStop(1, '#ffeedc00')
    ctx!.clearRect(0, 0, W, H)
    ctx!.globalAlpha = Math.sin(t * Math.PI) * 0.87
    ctx!.fillStyle = iris
    ctx!.fillRect(0, 0, W, H)
    ctx!.globalCompositeOperation = 'source-atop'
    ctx!.globalAlpha = 0.83 + t * 0.16
    ctx!.drawImage(ref, 0, 0)
    ctx!.globalCompositeOperation = 'source-over'
    raf = requestAnimationFrame(project)
  }
  glass.hidden = false
  raf = requestAnimationFrame(project)
  return cancel
}
