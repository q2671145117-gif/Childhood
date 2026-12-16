import { poseStyle as key, sheet, interrupt } from './printGeometry'
const full = { x: 0, y: 0, angle: 0, scale: 1, edges: [0, 0, 0, 0] }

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
