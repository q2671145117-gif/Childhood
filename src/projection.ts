import './projection.css'

// Both the moving picture and the stills on the framing table use this
// aperture. Coordinates are fractions of the screen, including its matte.
export function filmGate(w: number, h: number, ratio: number) {
  const aspect = w / h
  const tall = aspect >= 1.08 && ratio < 1 && aspect / ratio >= 1.83
  const wide = aspect <= 0.91 && ratio > 1 && ratio / aspect >= 1.83
  if (!tall && !wide) return
  const scale = tall ? Math.min((w * 0.424) / ratio, h) : Math.min(w / ratio, h * 0.438)
  return { tall, width: (scale * ratio) / w, height: scale / h }
}

// Same gate in the admin preview and on the home cover. Only an extreme
// aspect mismatch needs the gate. Keep the single native video intact and
// cast a few soft pools of its light into the margins, without readback.
export function projectFilm(
  frame: HTMLElement,
  video: HTMLVideoElement,
  surface: HTMLElement = video,
  crop?: { width: number; height: number; paint: (ctx: CanvasRenderingContext2D) => void },
) {
  const field = document.createElement('div')
  field.className = 'projection-field'
  field.setAttribute('aria-hidden', 'true')
  const light = document.createElement('canvas')
  light.width = 9
  light.height = 8
  const still = matchMedia('(prefers-reduced-motion:reduce)')
  const ctx = light.getContext('2d')
  field.append(light, document.createElement('i'), document.createElement('i'))
  let painted = false
  const wash = () => {
    if (
      !ctx ||
      !field.isConnected ||
      document.hidden ||
      surface.parentElement !== frame ||
      video.seeking ||
      video.readyState < 2
    )
      return
    if (still.matches && painted) return
    try {
      if (crop) crop.paint(ctx)
      else ctx.drawImage(video, 0, 0, light.width, light.height)
      painted = true
    } catch {
      /* The matte also works without the projected light. */
    }
  }
  const clear = () => {
    field.remove()
    for (const key of ['--gate-w', '--gate-h']) frame.style.removeProperty(key)
    delete frame.dataset.winding
    ctx?.clearRect(0, 0, light.width, light.height)
    painted = false
  }
  const compose = () => {
    const w = frame.clientWidth,
      h = frame.clientHeight
    if (!w || !h || !video.videoWidth || !video.videoHeight) return clear()
    const gate = filmGate(w, h, crop ? crop.width / crop.height : video.videoWidth / video.videoHeight)
    if (!gate) return clear()
    frame.style.setProperty('--gate-w', gate.width * 100 + '%')
    frame.style.setProperty('--gate-h', gate.height * 100 + '%')
    frame.dataset.winding = gate.tall ? 'vertical' : 'horizontal'
    if (field.parentElement !== frame) frame.prepend(field)
    wash()
  }
  const watch = new ResizeObserver(compose)
  watch.observe(frame)
  video.addEventListener('resize', compose)
  video.addEventListener('loadeddata', compose)
  video.addEventListener('emptied', clear)
  video.addEventListener('timeupdate', wash)
  video.addEventListener('seeked', wash)
  compose()
  return () => {
    watch.disconnect()
    video.removeEventListener('resize', compose)
    video.removeEventListener('loadeddata', compose)
    video.removeEventListener('emptied', clear)
    video.removeEventListener('timeupdate', wash)
    video.removeEventListener('seeked', wash)
    clear()
    light.width = 0
  }
}
