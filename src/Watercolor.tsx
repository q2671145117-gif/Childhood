import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import MaskWorker from './watercolor.worker?worker&inline'
import { pool, size } from './watercolorMask'

// Start the one reusable wash as the first thumbnails arrive. Keep the
// original canvas path available to browsers without worker-side drawing.
let pigment: HTMLCanvasElement | undefined
export function useWatercolorMask() {
  const [mask, setMask] = useState<typeof pigment | null>(pigment)
  useEffect(() => {
    if (mask !== undefined) return
    const paper = document.createElement('canvas')
    paper.width = paper.height = size
    const ctx = paper.getContext('2d', { willReadFrequently: true })
    if (!ctx) return setMask(null)
    let worker: Worker | undefined
    let timer: number | undefined
    // Some embedded browsers allow construction but never post a result.
    // Detach callbacks before drawing locally so late worker messages cannot
    // replace a wash, or start a second pass after leaving the room.
    const stop = () => {
      clearTimeout(timer)
      if (worker) {
        worker.onmessage = worker.onerror = worker.onmessageerror = null
        worker.terminate()
        worker = undefined
      }
    }
    const finish = (frame?: ImageData) => {
      stop()
      if (frame) ctx.putImageData(frame, 0, 0)
      pigment = paper
      setMask(paper)
    }
    const fallback = () => {
      stop()
      // Embedded browsers can block workers. Leave time for scrolling and
      // the first print to appear between batches of strokes.
      const brush = pool(ctx)
      function draw() {
        const until = performance.now() + 16
        do {
          const stroke = brush.next()
          if (stroke.done) return finish(stroke.value)
        } while (performance.now() < until)
        timer = window.setTimeout(draw)
      }
      draw()
    }
    if (!window.Worker || !window.OffscreenCanvas) fallback()
    else {
      try {
        worker = new MaskWorker()
        worker.onmessage = ({ data }) => (data ? finish(data) : fallback())
        worker.onerror = (event) => {
          event.preventDefault()
          fallback()
        }
        worker.onmessageerror = fallback
        timer = window.setTimeout(fallback, 3000)
        worker.postMessage('paint')
      } catch {
        fallback()
      }
    }
    return stop
  }, [mask])
  return mask
}

export const Watercolor = memo(function Watercolor({
  mask,
  color,
  small = false,
}: {
  mask: HTMLCanvasElement | null
  color: string
  small?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const n = small ? 104 : size
  useLayoutEffect(() => {
    const ctx = canvas.current!.getContext('2d')
    if (!ctx || !mask) {
      // A low memory device may allow the 48px colour reading only.
      canvas.current!.style.background =
        'radial-gradient(ellipse closest-side,' + color + ' 70%, transparent 90%)'
      return
    }
    ctx.globalCompositeOperation = 'copy'
    ctx.drawImage(mask, 0, 0, n, n)
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = color
    ctx.fillRect(0, 0, n, n)
  }, [mask, n, color])
  return <canvas ref={canvas} width={n} height={n} aria-hidden />
})
