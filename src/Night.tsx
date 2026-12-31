import { memo, useLayoutEffect, useRef, useState } from 'react'
import { moonAt } from './days'

function randomSource() {
  let n = 74
  return () => (n = (n * 16807) % 2147483647) / 2147483647
}

// A static long exposure. Only its parent moves, even on very large screens.
export const Night = memo(function Night() {
  const sky = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = sky.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    function draw() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight
      if (!ctx || !w || !h) return
      const scale = Math.min(devicePixelRatio, 1.75, 2350 / w)
      const width = Math.round(w * scale)
      const height = Math.round(h * scale)
      if (canvas.width === width && canvas.height === height) return
      canvas.width = width
      canvas.height = height
      ctx.scale(scale, scale)
      const random = randomSource()
      for (let i = 0; i < (w * h) / 1260; i++) {
        const x = w * random(),
          y = h * random(),
          r = random() ** 9
        const length = r * 2.7
        ctx.globalAlpha = 0.22 + random() * 0.64
        ctx.fillStyle = random() > 0.7 ? '#fadaae' : '#d9ebff'
        ctx.beginPath()
        ctx.arc(x, y, 0.28 + r * 0.74, 0, Math.PI * 2)
        ctx.fill()
        if (r > 0.82) {
          const flare = ctx.createRadialGradient(x, y, 0, x, y, 3 * length)
          flare.addColorStop(0, '#e9eaff58')
          flare.addColorStop(1, '#ecfeff00')
          ctx.fillStyle = flare
          ctx.fillRect(x - 3 * length, y - 3 * length, 6 * length, 6 * length)
          if (r > 0.86) {
            ctx.fillStyle = '#ffe8bfb3'
            ctx.fillRect(x - 0.35, y - length * 1.3, 0.7, length * 2.6)
            ctx.fillRect(x - length, y - 0.35, length * 2, 0.7)
          }
        }
      }
      ctx.strokeStyle = '#d5ecff'
      for (let i = 0; i < 180; i++) {
        const r = Math.max(w, h) * (0.46 + random() * 1.27)
        ctx.globalAlpha = 0.05 + random() * 0.14
        const angle = 1.5 * Math.PI + (random() - 0.5) * 1.95
        ctx.lineWidth = 0.48 + random() * 0.29
        ctx.beginPath()
        ctx.arc(w / 2, h * 1.64, r, angle, angle + random() * 0.09)
        ctx.stroke()
      }
    }
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    draw()
    return () => observer.disconnect()
  }, [])
  return (
    <div className="observatory-sky" aria-hidden>
      <canvas ref={sky} />
    </div>
  )
})

// The stars share the empty shoulders of the dial. Change the trail only
// once on landing, not for each day passing under the dial during a swipe.
export const Starfall = memo(function Starfall({ landing }: { landing?: number }) {
  const last = useRef(landing)
  const [sky] = useState(() => matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 520px)'))
  const [flight, fly] = useState<{ to: number; back: boolean }>()
  useLayoutEffect(() => {
    if (landing === undefined || last.current === landing) return
    if (last.current !== undefined && sky.matches) fly({ to: landing, back: landing < last.current })
    last.current = landing
  }, [landing, sky])
  useLayoutEffect(() => {
    // A cancelled streak should not return when a phone rotates upright.
    const clear = () => fly(undefined)
    sky.addEventListener('change', clear)
    return () => sky.removeEventListener('change', clear)
  }, [sky])
  return (
    <div className="dial-stars" aria-hidden>
      <i />
      <i />
      <i />
      <i />
      {flight && (
        <span key={flight.to} data-back={flight.back || undefined}>
          <i className="shooting-star" onAnimationEnd={() => fly(undefined)} />
        </span>
      )}
    </div>
  )
})

export const Moon = memo(function Moon({ day }: { day: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { phase, name } = moonAt(day)
  useLayoutEffect(() => {
    const n = 128
    const ctx = ref.current!.getContext('2d')
    if (!ctx) return
    const disk = ctx.createImageData(n, n)
    const random = randomSource()
    const sunX = Math.sin(phase * Math.PI * 2)
    const sunZ = -Math.cos(phase * Math.PI * 2)
    for (let i = 0; i < n * n; i++) {
      const x = ((i % n) - 63.5) / 64
      const y = (Math.floor(i / n) - 63.5) / 64
      const square = 1 - x * x - y * y
      if (square < 0) continue
      const z = Math.sqrt(square)
      const diffuse = Math.max(0, sunX * x + sunZ * z) ** 0.34
      const tex = 0.88 + random() * 0.11 + 0.037 * Math.sin(x * 28 + y * 9) + 0.052 * Math.cos(x * 9 + y * 6)
      const light = diffuse * tex
      disk.data[i * 4] = 55 + 225 * light
      disk.data[i * 4 + 1] = 68 + 176 * light
      disk.data[i * 4 + 2] = 83 + 111 * light
      disk.data[i * 4 + 3] = Math.min(255, square * 8000)
    }
    ctx.putImageData(disk, 0, 0)
  }, [phase])
  return (
    <canvas
      ref={ref}
      width="128"
      height="128"
      title={'当日月相推算 · ' + name}
      aria-label={'当日月相推算，' + name}
      role="img"
      className="lunar-light"
    />
  )
})
