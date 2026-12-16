// The little print may be rotated, magnified by a camera or cropped to a
// Polaroid. Uncrop its four edges rather than stretching it to the screen.
type Rect = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>
export function printPose(
  rect: Rect,
  angle: number,
  boxAspect: number,
  frame: { width: number; height: number },
  viewport: { width: number; height: number },
  cover: boolean,
  x = 0.5,
  y = 0.5,
) {
  const radians = (angle * Math.PI) / 180
  const c = Math.cos(radians),
    s = Math.sin(radians)
  const w = rect.width / (Math.abs(c) + Math.abs(s) / boxAspect)
  const h = rect.height / (Math.abs(c) + Math.abs(s) * boxAspect)
  const scale = (cover ? Math.max : Math.min)(w / frame.width, h / frame.height)
  const cropX = 1 - Math.min(1, w / (scale * frame.width))
  const cropY = 1 - Math.min(1, h / (scale * frame.height))
  const dx = (x - 0.5) * (w - scale * frame.width)
  const dy = (y - 0.5) * (h - scale * frame.height)
  return {
    x: rect.left + (rect.width - viewport.width) / 2 + dx * c - dy * s,
    y: rect.top + (rect.height - viewport.height) / 2 + dx * s + dy * c,
    angle,
    scale,
    edges: [cropY * y, cropX * (1 - x), cropY * (1 - y), cropX * x],
  }
}

type Pose = ReturnType<typeof printPose>
export function poseStyle({ x, y, angle, scale, edges }: Pose) {
  return {
    transform: 'translate3d(' + x + 'px,' + y + 'px,0) rotate(' + angle + 'deg) scale(' + scale + ')',
    clipPath: 'inset(' + edges.map((v) => v * 100 + '%').join(' ') + ')',
  }
}

function angleOf(from: HTMLElement) {
  let degrees = 0
  for (let node: HTMLElement | null = from; node && node.tagName !== 'MAIN'; node = node.parentElement) {
    const { rotate, transform } = getComputedStyle(node)
    if (rotate.endsWith('deg')) degrees += Number.parseFloat(rotate.split(' ').pop()!) || 0
    if (transform !== 'none') {
      const matrix = new DOMMatrixReadOnly(transform)
      degrees += (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI
    }
  }
  return Math.abs(degrees) > 36 ? 0 : degrees
}

function fraction(value: string) {
  return value.endsWith('%') ? Math.min(1, Math.max(0, parseFloat(value) / 100)) : 0.5
}

type Size = { width: number; height: number }
export function positionPrint(from: HTMLImageElement, frame: Size, viewport: Size) {
  const rect = from.getBoundingClientRect()
  const style = getComputedStyle(from)
  const [x, y] = style.objectPosition.split(' ').map(fraction)
  return printPose(
    rect,
    angleOf(from),
    from.offsetWidth / from.offsetHeight,
    frame,
    viewport,
    style.objectFit === 'cover',
    x,
    y,
  )
}

function sharpest(from: HTMLImageElement) {
  const holder = from.parentElement?.closest(':not(.print-mount)')
  const detail = holder?.querySelector<HTMLImageElement>('img.print-detail.ready,img.duet-detail[data-ready]')
  return detail?.naturalWidth ? detail : from
}

// A short-lived display copy of an already decoded image. It travels
// independently of the real viewer so zoom, focus, Back and HD loading never
// have to wait for the motion. No new URL, export, or pixel reads.
export function sheet(modal: HTMLElement, from: HTMLImageElement, image = sharpest(from)) {
  const viewport = { width: modal.clientWidth, height: modal.clientHeight }
  const w = image.naturalWidth,
    h = image.naturalHeight
  if (!w || !h || !viewport.width || !viewport.height || !from.offsetHeight) return
  const rect = from.getBoundingClientRect()
  if (rect.width < 24 || rect.height < 24) return
  const fit = Math.min(viewport.width / w, viewport.height / h)
  const frame = { width: w * fit, height: h * fit }
  const start = positionPrint(from, frame, viewport)
  const copy = document.createElement('canvas')
  copy.className = 'lift-print'
  copy.setAttribute('aria-hidden', 'true')
  const scale = Math.min(1, 1840 / Math.max(w, h), fit * devicePixelRatio)
  copy.width = Math.max(1, Math.round(w * scale))
  copy.height = Math.max(1, Math.round(h * scale))
  copy.style.width = frame.width + 'px'
  copy.style.height = frame.height + 'px'
  const ctx = copy.getContext('2d')
  if (!ctx) return
  try {
    ctx.drawImage(image, 0, 0, copy.width, copy.height)
  } catch {
    // An image can be replaced or its decode discarded between frames.
    // The actual viewer, including its retry path, still opens normally.
    return
  }
  return { start, copy, viewport, frame }
}

export function interrupt(stop: () => void) {
  const events = new AbortController()
  // The document can lose its animation timeline on a page-cache restore.
  const timer = window.setTimeout(stop, 1100)
  for (const type of [
    'pointerdown',
    'wheel',
    'keydown',
    'resize',
    'pagehide',
    'visibilitychange',
    'hashchange',
    'popstate',
  ])
    window.addEventListener(type, stop, { capture: true, signal: events.signal, passive: true })
  return () => {
    window.clearTimeout(timer)
    events.abort()
  }
}
