import { WindowKey, type Stop } from './post/WindowKey'
import { cue } from '../cue'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Eraser, Heart, Wind, X } from 'lucide-react'

// A removable sheet of condensation on the empty window. Only the haze
// is drawn. No photograph, text or visitor's strokes are read or stored.
function mist(canvas: HTMLCanvasElement, ratio: number) {
  const { width: w, height: h } = canvas
  const pen = canvas.getContext('2d')
  if (!pen || pen.isContextLost?.()) return null
  const glow = pen.createRadialGradient(w * 0.48, h * 0.45, 0, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.59)
  glow.addColorStop(0, '#e2eeefeb')
  glow.addColorStop(0.5, '#e3edefd9')
  glow.addColorStop(0.77, '#f6f7ee9c')
  glow.addColorStop(1, '#f0f6ed21')
  pen.fillStyle = glow
  pen.fillRect(0, 0, w, h)
  for (let i = 0; i < (w * h) / 160; i++) {
    const x = Math.random() * w,
      y = Math.random() * h
    const r = ratio * (0.27 + Math.random() ** 8 * 1.08)
    pen.fillStyle = '#76a2b332'
    pen.beginPath()
    pen.ellipse(x, y, r, r * 1.16, 0, 0, 2 * Math.PI)
    pen.fill()
    pen.fillStyle = '#ffffffe6'
    pen.fillRect(x - r * 0.3, y + r * 0.5, r, r * 0.44)
  }
  pen.globalCompositeOperation = 'destination-out'
  pen.lineCap = 'round'
  pen.lineJoin = 'round'
  pen.lineWidth = Math.min(w, h) * 0.057
  pen.shadowBlur = pen.lineWidth * 0.3
  pen.shadowColor = '#000'
  return pen
}

function Glass({ exit }: { exit: (failed?: boolean) => void }) {
  const surface = useRef<HTMLCanvasElement>(null)
  const brush = useRef<CanvasRenderingContext2D | null>(null)
  const prompt = useRef<HTMLSpanElement>(null)
  const heart = useRef<HTMLButtonElement>(null)
  const move = useRef<{ id: number; x: number; y: number } | undefined>(undefined)
  const drawing = useRef(0)
  const start = useCallback(
    (resizeOnly = false) => {
      const canvas = surface.current
      if (!canvas || !prompt.current) return
      const ratio = Math.min(devicePixelRatio, 1.6, 1700 / canvas.clientWidth, 1500 / canvas.clientHeight)
      const w = Math.round(canvas.clientWidth * ratio)
      const h = Math.round(canvas.clientHeight * ratio)
      // The first stroke after a rotation can precede ResizeObserver.
      // Fit immediately without letting the later callback erase that stroke.
      if (resizeOnly && brush.current && w === canvas.width && h === canvas.height) return brush.current
      cancelAnimationFrame(drawing.current)
      move.current = undefined
      // A phone may refuse a large canvas or lose it on rotation. Only
      // dismiss the drawing, leaving the current station and view intact.
      try {
        canvas.width = w
        canvas.height = h
        brush.current = mist(canvas, ratio)
      } catch {
        brush.current = null
      }
      if (!brush.current) {
        exit(true)
        return
      }
      prompt.current.hidden = false
      return brush.current
    },
    [exit],
  )
  useLayoutEffect(() => {
    const canvas = surface.current!
    const release = () => {
      cancelAnimationFrame(drawing.current)
      brush.current = null
      canvas.width = canvas.height = 0
    }
    if (!start()) return release
    const resize = new ResizeObserver(() => start(true))
    const lost = () => exit(true)
    canvas.addEventListener('contextlost', lost)
    resize.observe(canvas)
    heart.current?.focus({ preventScroll: true })
    return () => {
      resize.disconnect()
      canvas.removeEventListener('contextlost', lost)
      release()
    }
  }, [start, exit])

  const sketch = () => {
    const ctx = start()
    if (!ctx) return
    prompt.current!.hidden = true
    const c = ctx.canvas
    const r = Math.min(c.width, c.height) * 0.016
    const x = c.width / 2,
      y = c.height * 0.42
    ctx.beginPath()
    ctx.moveTo(x, y + 15 * r)
    ctx.bezierCurveTo(x - 31 * r, y - 6 * r, x - 9 * r, y - 21 * r, x, y - 7 * r)
    ctx.bezierCurveTo(x + 12 * r, y - 23 * r, x + 27 * r, y - 3 * r, x, y + 15 * r)
    const at = performance.now()
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const reveal = (now: number) => {
      const t = still ? 1 : Math.min(1, (now - at) / 1100)
      ctx.setLineDash([t * 105 * r, r * 210])
      ctx.stroke()
      if (t < 1) drawing.current = requestAnimationFrame(reveal)
    }
    drawing.current = requestAnimationFrame(reveal)
  }
  return (
    <div className="train-breath">
      <canvas
        ref={surface}
        aria-label="用手指或鼠标在雾气上画画"
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return
          const ctx = start(true)
          if (!ctx) return
          cancelAnimationFrame(drawing.current)
          prompt.current!.hidden = true
          const c = e.currentTarget
          c.setPointerCapture(e.pointerId)
          const x = (e.nativeEvent.offsetX * c.width) / c.clientWidth,
            y = (e.nativeEvent.offsetY * c.height) / c.clientHeight
          ctx.setLineDash([])
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + 0.1, y + 0.1)
          ctx.stroke()
          move.current = { id: e.pointerId, x, y }
        }}
        onPointerMove={(e) => {
          const p = move.current
          const ctx = brush.current
          if (!ctx || !p || p.id !== e.pointerId) return
          const c = e.currentTarget
          const x = (e.nativeEvent.offsetX * c.width) / c.clientWidth,
            y = (e.nativeEvent.offsetY * c.height) / c.clientHeight
          ctx.beginPath()
          ctx.moveTo(p.x, p.y)
          ctx.lineTo(x, y)
          ctx.stroke()
          p.x = x
          p.y = y
        }}
        onLostPointerCapture={() => {
          move.current = undefined
        }}
      />
      <span ref={prompt}>在车窗上画一画</span>
      <div className="train-fog-tools">
        <button ref={heart} onClick={sketch}>
          <Heart />
          画颗心
        </button>
        <button onClick={() => start()}>
          <Eraser />
          重画
        </button>
        <button onClick={() => exit()}>
          <X />
          擦净
        </button>
      </div>
    </div>
  )
}

export function Breath(stop: Stop) {
  const [state, draw] = useState<'idle' | 'drawing' | 'done' | 'failed'>('idle')
  const key = useRef<HTMLButtonElement>(null)
  const exit = useCallback((failed = false) => {
    draw(failed ? 'failed' : 'done')
  }, [])
  useLayoutEffect(() => {
    if (state !== 'drawing') {
      if (state !== 'idle') key.current?.focus({ preventScroll: true })
      return
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open],.top.expanded')) {
        e.preventDefault()
        exit()
      }
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [state, exit])
  return (
    <div className="train-mist" onPointerDown={(e) => e.stopPropagation()}>
      {state === 'drawing' ? (
        <Glass exit={exit} />
      ) : (
        <div className="train-fog-tools train-window-tools">
          <button
            ref={key}
            className="train-fog-key"
            aria-label={state === 'failed' ? '暂时画不了，再试一次' : undefined}
            onClick={() => {
              cue('mist')
              draw('drawing')
            }}
          >
            <Wind />
            {state === 'failed' ? '再试一次' : '呵一口气'}
          </button>
          <WindowKey {...stop} />
        </div>
      )}
    </div>
  )
}
