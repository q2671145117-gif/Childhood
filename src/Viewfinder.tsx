import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from 'react'
import type { Photo } from './types'

type Size = { width: number; height: number }
type Point = { x: number; y: number }
type Grip = Point & { id: number; offset: Point; moved: boolean }

// Use the first decoded layer of this print. No URL hand-off, pixel
// readback or second canvas. A missing original leaves the proof usable.
function miniature(canvas: HTMLCanvasElement, layers: Element) {
  let live = true
  async function expose(image: HTMLImageElement) {
    if (!live || !image.complete || !image.naturalWidth) return
    try {
      if (!image.classList.contains('pv-loaded')) await image.decode?.()
      if (!live || !layers.contains(image) || !image.complete || !image.naturalWidth) return
      const context = canvas.getContext('2d')
      if (!context) return
      const scale = Math.min(1, 320 / Math.max(image.naturalWidth, image.naturalHeight))
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      canvas.dataset.ready = ''
      live = false
      layers.removeEventListener('load', loaded, true)
    } catch {
      // A responsive image may change during decode. Wait for the next load.
    }
  }
  function loaded(e: Event) {
    if (e.target instanceof HTMLImageElement) void expose(e.target)
  }
  layers.addEventListener('load', loaded, true)
  // Exposure already decoded the display layer. Leave the other sizes alone.
  const developed = layers.querySelector<HTMLImageElement>('img.pv-loaded')
  if (developed) void expose(developed)
  if (live) for (const image of layers.querySelectorAll('img')) void expose(image)
  return () => {
    live = false
    layers.removeEventListener('load', loaded, true)
    delete canvas.dataset.ready
    canvas.width = 0
  }
}

export function Viewfinder({
  track,
  photo,
  stage,
  zoom,
  move,
  wake,
}: {
  track: RefObject<HTMLDivElement | null>
  photo: Photo
  stage: Size
  zoom: Point & { k: number }
  move: (point: Point) => void
  wake: () => void
}) {
  const paper = useRef<HTMLCanvasElement>(null)
  const grip = useRef<Grip | null>(null)
  useLayoutEffect(() => {
    const layers = track.current?.querySelector('[data-slot="0"] > div')
    const canvas = paper.current
    if (!layers || !canvas) return
    const release = miniature(canvas, layers)
    const button = canvas.closest('button')
    return () => {
      release()
      if (button === document.activeElement) button?.closest('dialog')?.focus({ preventScroll: true })
    }
  }, [track, photo.id])
  useLayoutEffect(() => {
    // A rotation can move the contact print out from under a held finger.
    const button = paper.current?.closest('button')
    const held = grip.current
    if (!button || !held) return
    grip.current = null
    delete button.dataset.panning
    if (button.hasPointerCapture(held.id)) button.releasePointerCapture(held.id)
  }, [stage.width, stage.height])

  // Coordinates are fractions of the contained print, never of the matte.
  const scale = Math.min(stage.width / photo.width, stage.height / photo.height) * zoom.k
  const w = photo.width * scale
  const h = photo.height * scale
  if (!(w > stage.width || h > stage.height)) return null
  const width = Math.min(1, stage.width / w)
  const height = Math.min(1, stage.height / h)
  const x = 0.5 - zoom.x / w
  const y = 0.5 - zoom.y / h
  const percent = (n: number) => n * 100 + '%'
  function locate(e: PointerEvent) {
    const box = paper.current!.getBoundingClientRect()
    return { x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height }
  }
  function aim(at: Point) {
    move({ x: (0.5 - at.x) * w, y: (0.5 - at.y) * h })
  }
  function release(e: PointerEvent<HTMLButtonElement>) {
    const held = grip.current
    if (!held || held.id !== e.pointerId) return
    grip.current = null
    delete e.currentTarget.dataset.panning
    if (!held.moved && e.type === 'pointerup') aim(locate(e))
    wake()
  }
  return (
    <button
      type="button"
      className="pv-viewfinder"
      aria-label="取景窗"
      aria-description="轻点或拖动取景窗移动照片。方向键平移，回车键居中。"
      aria-keyshortcuts="ArrowUp ArrowRight ArrowDown ArrowLeft Enter"
      title="轻点、拖动或用方向键移动照片，回车键居中"
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || grip.current) return
        wake()
        const at = locate(e)
        const inside = Math.abs(x - at.x) <= width / 2 && Math.abs(y - at.y) <= height / 2
        const offset = inside ? { x: at.x - x, y: at.y - y } : { x: 0, y: 0 }
        grip.current = { id: e.pointerId, x: e.clientX, y: e.clientY, offset, moved: false }
        e.currentTarget.setPointerCapture(e.pointerId)
        e.currentTarget.dataset.panning = ''
      }}
      onPointerMove={(e) => {
        const held = grip.current
        if (!held || e.pointerId !== held.id) return
        if (!held.moved && Math.hypot(e.clientX - held.x, e.clientY - held.y) < 3) return
        held.moved = true
        const at = locate(e)
        aim({ x: at.x - held.offset.x, y: at.y - held.offset.y })
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onClick={(e) => {
        if (!e.detail) move({ x: 0, y: 0 })
      }}
      onKeyDown={(e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return
        const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
        const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
        if (!dx && !dy) return
        e.preventDefault()
        e.stopPropagation()
        wake()
        aim({ x: x + (dx * width) / 5, y: y + (dy * height) / 5 })
      }}
    >
      <span
        className="pv-miniature"
        style={{ aspectRatio: String(w / h), width: 'min(var(--pv-map-w), var(--pv-map-h) * ' + w / h + ')' }}
      >
        <canvas ref={paper} aria-hidden />
        <span
          className="pv-reticle"
          aria-hidden
          style={{
            left: percent(x - width / 2),
            top: percent(y - height / 2),
            width: percent(width),
            height: percent(height),
          }}
        />
      </span>
    </button>
  )
}
