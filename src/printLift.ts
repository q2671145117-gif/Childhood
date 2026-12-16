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
const full = { x: 0, y: 0, angle: 0, scale: 1, edges: [0, 0, 0, 0] }
function key({ x, y, angle, scale, edges }: Pose) {
  return {
    transform: 'translate3d(' + x + 'px,' + y + 'px,0) rotate(' + angle + 'deg) scale(' + scale + ')',
    clipPath: 'inset(' + edges.map((v) => v * 100 + '%').join(' ') + ')',
  }
}

// Only mounted exhibition prints can be an origin. In an endless strip the
// same photograph can have several copies. Prefer the button that was pressed.
function source(id: string) {
  const list = document.querySelectorAll<HTMLImageElement>(
    'main img[data-print-source="' + CSS.escape(id) + '"]',
  )
  let best = 0,
    chosen: HTMLImageElement | undefined
  for (const img of list) {
    if (!img.naturalWidth || !img.isConnected || img.closest('[inert]')) continue
    const r = img.getBoundingClientRect()
    const width = Math.min(innerWidth, r.right) - Math.max(0, r.left)
    const height = Math.min(innerHeight, r.bottom) - Math.max(0, r.top)
    if (width < 28 || height < 28) continue
    const priority = img.closest('button:is(:focus,:hover)') ? 2 : 1
    const score = priority * width * height
    if (score > best) {
      best = score
      chosen = img
    }
  }
  return chosen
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

// A short-lived display copy of an already decoded image. It travels
// independently of the real viewer so zoom, focus, Back and HD loading never
// have to wait for the motion. No new URL, export, or pixel reads.
function sheet(modal: HTMLDialogElement, from: HTMLImageElement, image: HTMLImageElement) {
  const viewport = { width: modal.clientWidth, height: modal.clientHeight }
  const w = image.naturalWidth,
    h = image.naturalHeight
  if (!w || !h || !viewport.width || !viewport.height || !from.offsetHeight) return
  const rect = from.getBoundingClientRect()
  if (rect.width < 24 || rect.height < 24) return
  const fit = Math.min(viewport.width / w, viewport.height / h)
  const frame = { width: w * fit, height: h * fit }
  const style = getComputedStyle(from)
  const [x, y] = style.objectPosition.split(' ').map(fraction)
  const start = printPose(
    rect,
    angleOf(from),
    from.offsetWidth / from.offsetHeight,
    frame,
    viewport,
    style.objectFit === 'cover',
    x,
    y,
  )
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
  return { start, copy, viewport }
}

function interrupt(stop: () => void) {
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

function arrive(modal: HTMLDialogElement, from: HTMLImageElement) {
  const detail = from.parentElement?.querySelector<HTMLImageElement>(
    'img.print-detail.ready,img.duet-detail[data-ready]',
  )
  const shot = sheet(modal, from, detail?.naturalWidth ? detail : from)
  if (!shot) return
  const { copy, start } = shot
  modal.dataset.lift = 'true'
  modal.append(copy)
  const time = { duration: 560, easing: 'cubic-bezier(.21,.74,.22,1)' }
  const travel = copy.animate([key(start), key(full)], time)
  const animations = [
    travel,
    copy.animate([{ opacity: 1, offset: 0.71 }, { opacity: 0 }], {
      duration: time.duration,
      fill: 'forwards',
    }),
    modal.animate([{ backgroundColor: 'transparent' }, { backgroundColor: '#0e100f' }], time),
    modal
      .querySelector('.pv-stage')!
      .animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1, offset: 0.79 }], {
        duration: time.duration,
      }),
    modal
      .querySelector('.pv-controls')!
      .animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], { duration: time.duration }),
  ]
  const release = interrupt(stop)
  function stop() {
    release()
    animations.forEach((a) => a.cancel())
    copy.remove()
    copy.width = 0
  }
  travel.onfinish = stop
  return { copy, stop }
}

function putBack(modal: HTMLDialogElement, from: HTMLImageElement) {
  const content = modal.querySelector<HTMLElement>('.pv-slide[data-slot="0"] > div')
  const image =
    content?.querySelector<HTMLImageElement>('img.pv-loaded:last-child') ?? content?.querySelector('img')
  if (!image) return
  const shot = sheet(modal, from, image)
  if (!shot) return
  const { start, copy, viewport } = shot
  const current = image.getBoundingClientRect()
  // Continue from the actual release point after a downward drag.
  const scale = current.width / viewport.width
  if (scale > 1.01 || scale < 0.85) return
  const release = {
    ...full,
    scale,
    x: current.left + (current.width - viewport.width) / 2,
    y: current.top + (current.height - viewport.height) / 2,
  }
  const frame = document.createElement('div')
  frame.className = 'print-return'
  frame.setAttribute('aria-hidden', 'true')
  frame.append(copy)
  document.body.append(frame)
  const time: KeyframeAnimationOptions = {
    duration: 425,
    easing: 'cubic-bezier(.24,.68,.21,1)',
    fill: 'forwards',
  }
  const flight = copy.animate([key(release), key(start)], time)
  copy.animate([{ opacity: 1, offset: 0.75 }, { opacity: 0 }], { duration: time.duration, fill: 'forwards' })
  frame.animate(
    [
      { backgroundColor: 'rgb(14 16 15 / ' + (scale < 1 ? 0.55 : 0.96) + ')' },
      { backgroundColor: 'transparent' },
    ],
    time,
  )
  const clear = interrupt(stop)
  function stop() {
    clear()
    frame.remove()
    copy.width = 0
  }
  flight.onfinish = stop
}

export function liftPrint(modal: HTMLDialogElement, id: string, at?: number) {
  const quiet = matchMedia('(prefers-reduced-motion: reduce)')
  if (at === undefined || quiet.matches || document.hidden || !window.DOMMatrixReadOnly || !modal.animate)
    return
  const from = source(id)
  if (!from) return
  const opening = performance.now() - at < 465 ? arrive(modal, from) : undefined
  const url = location.href
  return (back: boolean) => {
    const early = opening?.copy.isConnected
    opening?.stop()
    // Never retain an image if the catalogue is withdrawn, the page changes,
    // or someone has gone on to a different picture in the viewer.
    if (
      early ||
      !back ||
      location.href !== url ||
      quiet.matches ||
      document.hidden ||
      document.fullscreenElement ||
      !from.isConnected ||
      from.dataset.printSource !== id ||
      modal.dataset.printId !== id
    )
      return
    putBack(modal, from)
  }
}
