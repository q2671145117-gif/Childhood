import { cameraAt, drawFrame, type Bounds, type Camera, type Size } from './framing'
import { projectFilm } from '../projection'
import type { Clip } from './clip'

// A single, muted local video drives the moving mask, its phone reflection,
// and the tint behind each screen. Stop drawing when hidden or paused.
export function followFrame(player: HTMLVideoElement, paint: () => void, clear?: () => void) {
  let frame = 0
  let repaint = 0
  let ended = false
  const draw = () => {
    if (!ended && !document.hidden && !player.seeking && player.readyState >= 2) paint()
  }
  const cancel = () => {
    if (frame) player.cancelVideoFrameCallback(frame)
    cancelAnimationFrame(repaint)
    frame = repaint = 0
  }
  const follow = () => {
    draw()
    if (ended || document.hidden || player.paused || player.ended) return
    if (player.requestVideoFrameCallback) frame = player.requestVideoFrameCallback(follow)
    else repaint = requestAnimationFrame(follow)
  }
  const sync = () => {
    cancel()
    // A paused native decoder may finish seeking one paint after the event.
    if (document.hidden) return
    draw()
    repaint = requestAnimationFrame(() => {
      if (player.paused) repaint = requestAnimationFrame(follow)
      else follow()
    })
  }
  const reset = () => {
    cancel()
    clear?.()
  }
  const events = ['loadeddata', 'resize', 'seeked', 'play', 'pause', 'ended']
  for (const event of events) player.addEventListener(event, sync)
  player.addEventListener('emptied', reset)
  document.addEventListener('visibilitychange', sync)
  sync()
  return () => {
    ended = true
    cancel()
    for (const event of events) player.removeEventListener(event, sync)
    player.removeEventListener('emptied', reset)
    document.removeEventListener('visibilitychange', sync)
  }
}

export function tint(
  screen: HTMLElement,
  player: HTMLVideoElement,
  crop: Camera | undefined,
  clip: Clip | null,
) {
  return projectFilm(
    screen.parentElement!,
    player,
    screen,
    crop && {
      width: crop.width,
      height: crop.height,
      paint: (ctx) => drawFrame(ctx, player, crop, clip),
    },
  )
}
export function matte(box: Bounds, size: Size) {
  return [
    box.y / size.height,
    1 - (box.x + box.width) / size.width,
    1 - (box.y + box.height) / size.height,
    box.x / size.width,
  ]
    .map((n) => Math.max(0, 100 * n) + '%')
    .join(' ')
}

// Translate the full, already-decoded frame behind the same aperture.
// The clip path travels with it. No layout reads on the playback path.
export function followCamera(video: HTMLVideoElement, size: Size, box: Camera, clip: Clip) {
  const clear = () => {
    video.style.removeProperty('translate')
    video.style.removeProperty('--matte')
  }
  const stop = followFrame(
    video,
    () => {
      const current = cameraAt(box, clip, video.currentTime)
      video.style.translate =
        (100 * (box.x - current.x)) / size.width + '% ' + (100 * (box.y - current.y)) / size.height + '%'
      video.style.setProperty('--matte', matte(current, size))
    },
    clear,
  )
  return () => {
    stop()
    clear()
  }
}
