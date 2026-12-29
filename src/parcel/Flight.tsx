import { useLayoutEffect, useRef } from 'react'
import { cue } from '../cue'
import { keepsake } from './stationery'
import { launch } from './launch'
import { endOfFlight, type Frame } from './dart'
import type { Letter } from './writing'

export type Journey = { from: Frame; letter: Letter; art: HTMLImageElement }
type Props = { trip: Journey; land: (error?: boolean) => void }

export default function Flight({ trip, land }: Props) {
  const sky = useRef<HTMLCanvasElement>(null)
  const finish = useRef(land)
  finish.current = land
  useLayoutEffect(() => {
    const target = sky.current!
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0,
      start = 0
    let active = true
    let front: HTMLCanvasElement | undefined, back: HTMLCanvasElement | undefined
    const stop = () => {
      if (!active) return
      active = false
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', end)
      media.removeEventListener('change', end)
      if (front) front.width = front.height = 0
      if (back) back.width = back.height = 0
      target.width = target.height = 0
    }
    const end = () => {
      stop()
      finish.current()
    }
    document.addEventListener('visibilitychange', end)
    media.addEventListener('change', end)
    try {
      if (media.matches || document.hidden) {
        end()
        return
      }
      front = keepsake(trip.art, trip.letter, 2.5)
      back = keepsake(trip.art, trip.letter, 2.5, true)
      const paint = launch(target, front, back, trip.from)
      const sounds = [360, 1110, 1970, 2760]
      function loop(now: number) {
        if (!active) return
        if (!start) start = now
        const time = now - start
        if (time >= endOfFlight + 720) return end()
        if (sounds.length && time > sounds[0]) {
          const at = sounds.shift()
          if (at === 2760) cue('wind', 0.46)
          else cue('paper', 0.38)
        }
        try {
          paint(time)
          frame = requestAnimationFrame(loop)
        } catch {
          stop()
          finish.current(true)
        }
      }
      paint(0)
      frame = requestAnimationFrame(loop)
    } catch {
      stop()
      finish.current(true)
    }
    return stop
  }, [trip])
  return <canvas ref={sky} className="mail-wings" aria-hidden />
}
