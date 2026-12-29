import { useState } from 'react'
import { centerOn, original, viewBox, type Framing, type Framed, type Size, type Camera } from './framing'

export type Stop = 'still' | 'start' | 'end'
type Path = { first: Framing; last: Framing; side: Stop }

function startFrom(sensor: Size, saved?: Framed): Path {
  const first = saved?.aim ?? original
  const to = saved?.box.to
  if (!saved || !to) return { first, last: first, side: 'still' }
  const last = {
    ...first,
    cx: (to.x + saved.box.width / 2) / sensor.width,
    cy: (to.y + saved.box.height / 2) / sensor.height,
  }
  return { first, last, side: 'start' }
}

// A pan translates one aperture between two points. Aspect and magnification
// always apply to both marks, so no animated stretching or upscaling is needed.
export function usePan(sensor: Size, saved?: Framed) {
  const [path, set] = useState(() => startFrom(sensor, saved))
  const [roundTrip, loop] = useState(!!saved?.box.roundTrip)
  const { first, last, side } = path
  const aim = side === 'end' ? last : first
  const head = viewBox(sensor, first)
  const tail = viewBox(sensor, last)
  const box = side === 'end' ? tail : head
  const motion = side !== 'still' && (head.x !== tail.x || head.y !== tail.y)
  const camera: Camera = motion ? { ...head, to: { x: tail.x, y: tail.y }, roundTrip } : head
  function adjust(next: Framing) {
    const focused = centerOn(sensor, next)
    if (side === 'still') {
      set({ first: focused, last: focused, side })
      return
    }
    const other = side === 'start' ? last : first
    const anchor = centerOn(sensor, { ...other, zoom: next.zoom, aspect: next.aspect })
    set({ first: side === 'start' ? focused : anchor, last: side === 'end' ? focused : anchor, side })
  }
  function shift(next: Stop) {
    if (next === 'still') loop(false)
    set(next === 'still' ? { first: aim, last: aim, side: next } : { first, last, side: next })
  }
  function restore() {
    set(startFrom(sensor))
    loop(false)
  }
  return { aim, side, adjust, first, head, tail, camera, box, shift, restore, roundTrip, loop }
}
