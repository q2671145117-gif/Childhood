import { memo, useLayoutEffect, useRef } from 'react'
import { quiet } from '../useTrack'

// Each movement is a new fold. Measure the tip in the coordinate system of
// this print so a reader can redirect the plane before it has landed.
export function Flight({ x, y, portrait }: { x: number; y: number; portrait: boolean }) {
  const route = useRef<SVGPathElement>(null)
  const plane = useRef<SVGGElement>(null)
  const coords = useRef<number[]>([])
  const w = portrait ? 1024 : 1536
  const h = portrait ? 1536 : 1024
  useLayoutEffect(() => {
    const path = route.current!
    const wing = plane.current!
    path.style.opacity = wing.style.opacity = '0'
    if (quiet() || document.hidden) return
    const [ox, oy, prev] = coords.current
    const [a, b] = prev === w ? [ox, oy] : [32, h - 109]
    const toX = (x * w) / 100 + (x > 55 ? -1 : 1) * (portrait ? 137 : 157)
    const toY = (y * h) / 100 - (portrait ? 121 : 84)
    const dx = toX - a,
      dy = toY - b
    const len = Math.hypot(dx, dy)
    if (len < 4) return
    const lift = Math.min(len * 0.58, h * 0.25, b * 0.7, toY * 0.7)
    const arch = Math.abs(dx) < 100 ? (x > 50 ? -1 : 1) * lift : 0
    path.setAttribute(
      'd',
      'M' +
        a +
        ',' +
        b +
        ' C' +
        (a + dx * 0.18 + arch) +
        ',' +
        (b - lift) +
        ' ' +
        (a + dx * 0.68 + arch) +
        ',' +
        (toY - lift) +
        ' ' +
        toX +
        ',' +
        toY,
    )
    const length = path.getTotalLength()
    // A non-repeating strip of dashes ends exactly at the nose of the plane.
    path.style.strokeDasharray = '6 9 '.repeat(13) + '0 ' + (length + 200)
    const duration = Math.min(1450, 530 + length * 0.7)
    const start = performance.now()
    let frame = 0
    function turn(t: number) {
      const u = Math.max(0, Math.min(1, (t - start) / duration))
      const position = (1 - Math.pow(1 - u, 1.45)) * length
      const pt = path.getPointAtLength(position)
      const ahead = path.getPointAtLength(position + 1)
      const angle = (Math.atan2(ahead.y - pt.y, ahead.x - pt.x) * 180) / Math.PI
      const scale = (portrait ? 1.28 : 1) * (0.78 + 0.36 * Math.sin(u * Math.PI))
      wing.setAttribute(
        'transform',
        'translate(' + pt.x + ' ' + pt.y + ') rotate(' + angle + ') scale(' + scale + ')',
      )
      const alpha = Math.min(1, u * 7, (1 - u) * 4)
      wing.style.opacity = String(alpha)
      path.style.opacity = String(alpha * 0.95)
      path.style.strokeDashoffset = String(195 - position)
      coords.current = [pt.x, pt.y, w]
      if (u < 1 && !document.hidden) frame = requestAnimationFrame(turn)
      else path.style.opacity = wing.style.opacity = '0'
    }
    frame = requestAnimationFrame(turn)
    return () => cancelAnimationFrame(frame)
  }, [x, y, portrait, w, h])
  return (
    <svg aria-hidden className="atlas-flight" viewBox={'0 0 ' + w + ' ' + h}>
      <path ref={route} fill="none" stroke="#fef8d6" strokeWidth="3.1" strokeLinecap="round" />
      <g ref={plane} stroke="#725637" strokeWidth="1.3" strokeLinejoin="round">
        <path d="M-35 -28 43 0 -33 24 -17 3 -29 7 -21 -3Z" fill="#fffdf6" />
        <path d="M-21 -3 43 0 -18 4 -29 7Z" fill="#f6c357" />
        <path d="M-29 7 -17 3 43 0 -21 0Z" stroke="none" fill="#b38b5c" />
      </g>
    </svg>
  )
}

// Independent paint details, no texture sampling, camera or photo content.
export const Seaside = memo(function Seaside({ portrait }: { portrait: boolean }) {
  const [x, y] = portrait ? [668, 883] : [258, 451]
  const [chimney, roof] = portrait ? [354, 466] : [1287, 393]
  const [tree, branch] = portrait ? [540, 192] : [607, 137]
  const water = portrait
    ? [
        [81, 173],
        [130, 204],
        [211, 107],
        [47, 830],
        [88, 1196],
        [740, 1350],
        [455, 1444],
        [887, 1401],
        [342, 1404],
      ]
    : [
        [123, 184],
        [187, 114],
        [82, 273],
        [471, 867],
        [578, 912],
        [752, 865],
        [910, 924],
        [1288, 848],
        [1417, 875],
      ]
  return (
    <svg
      className="atlas-weather"
      aria-hidden
      viewBox={portrait ? '0 0 1024 1536' : '0 0 1536 1024'}
      fill="none"
    >
      <g transform={'translate(' + x + ' ' + y + ')'} className="atlas-beacon">
        <circle r="30" fill="#ffc952" />
        <circle r="9" fill="#fffce3" />
      </g>
      <g transform={'translate(' + chimney + ' ' + roof + ')'} fill="#fffcf2">
        {[0, 1, 2].map((i) => (
          <path
            key={i}
            className="atlas-smoke"
            style={{ animationDelay: -i * 2.6 + 's' }}
            d="M-5 3C-12 0-13-7-4-9C-1-18 12-12 9-6Q17 6 4 5Z"
          />
        ))}
      </g>
      <g fill="#fff7f5" stroke="#c7745d" strokeWidth=".45">
        {Array.from({ length: 8 }, (_, i) => (
          <g
            key={i}
            transform={'translate(' + (tree + ((i * 73) % 118) - 70) + ' ' + (branch + ((i * 17) % 76)) + ')'}
          >
            <path
              className="atlas-petal"
              style={{ animationDelay: -i * 1.75 + 's' }}
              d="M0 0 Q-5 -12 5 -8 Q11 -2 0 0"
            />
          </g>
        ))}
      </g>
      <g className="atlas-fireflies">
        {Array.from({ length: 16 }, (_, i) => {
          const a = 0.1 + ((i * 7) % 16) * 0.051
          const b = 0.13 + ((i * 13) % 17) * 0.041
          return (
            <g
              key={i}
              transform={
                'translate(' + a * (portrait ? 1024 : 1536) + ' ' + b * (portrait ? 1536 : 1024) + ')'
              }
            >
              <g className="atlas-spark" style={{ animationDelay: -i * 1.65 + 's' }}>
                <circle r="8" fill="#ffce5d" opacity=".5" />
                <circle r="3" fill="#ffffbe" />
              </g>
            </g>
          )
        })}
      </g>
      <g fill="#ffffff">
        {water.map(([a, b], i) => (
          <g key={i} transform={'translate(' + a + ' ' + b + ')'}>
            <path
              className="atlas-ripple"
              style={{ animationDelay: -i * 1.4 + 's' }}
              d="M0 -9Q1 -1 20 0 Q1 1 0 9 Q-1 1 -20 0 Q-1 -1 0 -9Z"
            />
          </g>
        ))}
      </g>
    </svg>
  )
})
