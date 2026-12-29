import { useLayoutEffect, useRef, type PointerEvent } from 'react'
import { paper } from './stationery'
import { stroke, drawPencilLayer } from './pigments'
import { pageWidth, pageHeight, type Stroke } from './writing'

type Props = {
  fault: () => void
  enabled: boolean
  color: number
  marks: Stroke[]
  add: (newStroke: Stroke) => void
}

export default function Pencil({ enabled, color, marks, add, fault }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const active = useRef<{ index: number; line: Stroke } | null>(null)
  const applied = useRef<Stroke | null>(null)
  const tip = useRef<CanvasRenderingContext2D | null>(null)
  useLayoutEffect(() => {
    try {
      tip.current = paper(canvas.current!, 2.5)
    } catch {
      tip.current = null
      fault()
    }
  }, [])
  useLayoutEffect(() => {
    const pen = tip.current
    if (!pen) return
    if (applied.current && marks.at(-1) === applied.current) {
      applied.current = null
      return
    }
    drawPencilLayer(pen, marks)
    if (active.current) stroke(pen, active.current.line)
  }, [marks])
  function trace(e: PointerEvent<HTMLCanvasElement>) {
    const pen = tip.current
    if (!enabled || !pen || active.current?.index !== e.pointerId) return
    const { line } = active.current
    const offset = line.points.length
    const box = e.currentTarget.getBoundingClientRect()
    const samples = e.nativeEvent.getCoalescedEvents?.()
    for (const sample of samples?.length ? samples : [e.nativeEvent]) {
      const x = ((sample.clientX - box.x) * pageWidth) / box.width
      const y = ((sample.clientY - box.y) * pageHeight) / box.height
      const last = line.points.at(-1)
      if (last && Math.hypot(x - last.x, y - last.y) < 0.45) continue
      line.points.push({ x, y, pressure: sample.pointerType === 'pen' ? sample.pressure : 0.42 })
    }
    if (line.points.length !== offset) stroke(pen, line, offset)
  }
  function end(e: PointerEvent<HTMLCanvasElement>) {
    if (active.current?.index !== e.pointerId) return
    if (e.type === 'pointerup') trace(e)
    const { line } = active.current
    active.current = null
    if (line.points.length) {
      applied.current = line
      add(line)
    }
  }
  return (
    <canvas
      aria-label="彩铅画板"
      role="img"
      aria-hidden={!enabled}
      className="mail-sketch"
      data-enabled={enabled || undefined}
      ref={canvas}
      onPointerDown={(e) => {
        if (!enabled || !e.isPrimary || e.button !== 0 || active.current || !tip.current) return
        e.currentTarget.setPointerCapture(e.pointerId)
        active.current = { index: e.pointerId, line: { color, points: [] } }
        trace(e)
      }}
      onPointerMove={trace}
      onPointerUp={end}
      onLostPointerCapture={end}
      onPointerCancel={end}
      onContextMenu={(e) => e.preventDefault()}
    />
  )
}
