import { poseStyle, positionPrint, sheet, interrupt } from './printGeometry'
import type { Carry } from './scene'
import './carryPrint.css'

const sheetArea = () => document.querySelector<HTMLElement>('main .gallery :is(.wall, .index-viewport)')

// An explicit choice wins while it is still on the table. Once a visitor
// pans or scrolls past it, use the nearest visible print, not the first file.
export function inSight(preferred?: string) {
  const area = sheetArea()
  if (!area) return
  const view = area.getBoundingClientRect()
  const x = view.left + view.width / 2,
    y = view.top + view.height / 2
  let best: string | undefined
  let distance = Infinity
  for (const img of area.querySelectorAll<HTMLImageElement>('img[data-print-source]')) {
    const r = img.getBoundingClientRect()
    const dx = r.left + r.width / 2,
      dy = r.top + r.height / 2
    if (dx < view.left || dx > view.right || dy < view.top || dy > view.bottom) continue
    if (img.dataset.printSource === preferred || img.closest('[aria-current=true]'))
      return img.dataset.printSource
    const d = Math.hypot(dx - x, dy - y)
    if (d < distance) {
      distance = d
      best = img.dataset.printSource
    }
  }
  return best
}

// A scene change can keep one physical print in sight. Match the source
// itself, not its frame, author or the position of a recycled film slot.
function matchPrint(id: unknown, leaving: boolean) {
  if (typeof id !== 'string') return
  const prints = document.querySelectorAll<HTMLImageElement>(
    'main .gallery img[data-print-source="' + CSS.escape(id) + '"]',
  )
  const pane = sheetArea()?.getBoundingClientRect()
  let best: HTMLImageElement | undefined
  let size = 0
  for (const print of prints) {
    if (leaving && (!print.naturalWidth || !print.complete)) continue
    if (print.closest('[aria-hidden=true],.spread-retired')) continue
    const rect = print.getBoundingClientRect()
    if (rect.top < 0 || rect.bottom > innerHeight || rect.left < 0 || rect.right > innerWidth) continue
    if (
      pane &&
      (rect.left < pane.left - 2 ||
        rect.right > pane.right + 2 ||
        rect.top < pane.top - 2 ||
        rect.bottom > pane.bottom + 2)
    )
      continue
    const area = rect.width * rect.height
    if (area > size) {
      best = print
      size = area
    }
  }
  return best
}

// Move one uncropped print, not two differently cropped exposures of it.
// The departing scenery is already detached by React. Keep it inert for a
// fraction of a second rather than cloning a room or requesting its photos.
export const carryPrint: Carry = (prior, change) => {
  const origin = matchPrint(history.state?.wallTarget, true)
  const room = prior.querySelector<HTMLElement>('.gallery')
  if (!origin || !room) return false
  const root = document.documentElement
  const detail = origin.parentElement?.querySelector<HTMLImageElement>('.print-detail.ready')
  const shot = sheet(root, origin, detail?.naturalWidth ? detail : origin)
  if (!shot) return false
  const { copy, start, frame } = shot
  const top = room.getBoundingClientRect().top
  const index = room.querySelector('.index-viewport')
  const y = index?.scrollTop || 0
  root.dataset.match = 'start'
  change()
  const arrival = matchPrint(origin.dataset.printSource, false)
  if (!arrival || !arrival.offsetHeight || prior.isConnected) {
    delete root.dataset.match
    return true
  }
  const to = positionPrint(arrival, frame, shot.viewport)
  root.dataset.match = 'land'
  const previous = document.createElement('div')
  previous.className = 'previous-room'
  previous.inert = true
  previous.setAttribute('aria-hidden', 'true')
  previous.style.top = top + 'px'
  origin.dataset.match = ''
  arrival.dataset.match = ''
  copy.className = 'travelling-print'
  previous.append(room)
  document.body.append(previous, copy)
  if (index) index.scrollTop = y
  const dissolve = previous.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 370,
    fill: 'both',
    easing: 'ease-in-out',
  })
  const glide = copy.animate([poseStyle(start), poseStyle(to)], {
    duration: 680,
    easing: 'cubic-bezier(.35,.29,.12,1)',
    fill: 'both',
  })
  const release = interrupt(clear)
  function clear() {
    release()
    delete root.dataset.match
    delete arrival?.dataset.match
    previous.remove()
    copy.remove()
    dissolve.cancel()
    glide.cancel()
  }
  void dissolve.finished.then(
    () => previous.remove(),
    () => undefined,
  )
  void glide.finished.then(clear, () => undefined)
  return true
}
