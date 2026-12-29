import { useEffect, useRef } from 'react'
import type { Player } from './Deck'

// The level windows follow the actual mix, including waves and page sounds.
// The analyser is a temporary branch. Nothing is rerouted or recorded.
export default function Meter({ player, playing }: { player: Player; playing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const pen = ref.current!.getContext('2d')
    if (!pen) return
    const bands = [1, 2, 3, 4, 5, 6, 7, 9, 12, 15, 19, 24, 30, 38, 49, 64, 83, 109, 144, 188, 250]
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    let branch: ReturnType<Player['meter']>
    let frame = 0
    let then = 0
    const amplitudes = new Uint8Array(512)
    function draw() {
      if (!pen) return
      pen.clearRect(0, 0, 240, 64)
      for (let i = 0; i < 20; i++) {
        let peak = 0
        for (let j = bands[i]; j < bands[i + 1]; j++) peak = Math.max(peak, amplitudes[j])
        const steps = Math.round(Math.pow(peak / 255, 0.86) * 8)
        for (let k = 0; k < 8; k++) {
          pen.fillStyle =
            k < steps
              ? k === 7
                ? '#ff9669'
                : k >= 5
                  ? '#ffd576'
                  : '#ffea9f'
              : k === 0 && playing
                ? '#daac67'
                : '#ccb67635'
          pen.fillRect(i * 12 + 2, 57 - k * 8, 8, 5)
        }
      }
    }
    function clock(now: number) {
      if (now - then > 48) {
        branch?.analyser.getByteFrequencyData(amplitudes)
        then = now
        draw()
      }
      frame = requestAnimationFrame(clock)
    }
    function stop() {
      cancelAnimationFrame(frame)
      branch?.detach()
      branch = undefined
    }
    function update() {
      stop()
      amplitudes.fill(0)
      draw()
      if (playing && !document.hidden && !reduced.matches) {
        branch = player.meter()
        if (branch) frame = requestAnimationFrame(clock)
      }
    }
    update()
    reduced.addEventListener('change', update)
    document.addEventListener('visibilitychange', update)
    return () => {
      stop()
      reduced.removeEventListener('change', update)
      document.removeEventListener('visibilitychange', update)
    }
  }, [player, playing])
  return (
    <span className="deck-meter" aria-hidden>
      <canvas width="240" height="64" ref={ref} />
    </span>
  )
}
