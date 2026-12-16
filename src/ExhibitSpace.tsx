import { useId } from 'react'
import { BranchShade } from './BranchShade'

export type Space = {
  w: number
  h: number
  eye: number
  focus: number
  floor: number
  pitch: number
  radius: number
  travel: number
  angle: number
  position: number
  dark: boolean
}
type Edge = { x: number; y: number }
function face(a: Edge, b: Edge) {
  return 'M' + a.x + ' 0H' + b.x + 'V' + b.y + 'L' + a.x + ' ' + a.y + 'Z'
}
// Project the feet of the walls from the very same circle and eye as the
// photograph transforms. Only the prints require full-resolution 3D layers.
export function ExhibitSpace({ space: s }: { space: Space }) {
  const id = useId()
  const { w, h, eye, focus, floor, pitch, radius, travel, angle, position, dark } = s
  const walls = []
  for (let slot = Math.round(position) - 1; slot <= Math.round(position) + 1; slot++) {
    const radians = ((slot - position) * angle * Math.PI) / 180
    const sin = Math.sin(radians),
      cos = Math.cos(radians)
    function edge(x: number, depth = 0) {
      const z = travel + (radius - depth) * cos - x * sin - radius
      const scale = focus / (focus - z)
      return { x: w * 0.5 + (x * cos + (radius - depth) * sin) * scale, y: eye + floor * scale }
    }
    const l = edge(-pitch / 2),
      r = edge(pitch / 2)
    if (l.x >= w || r.x <= 0 || l.x >= r.x) continue
    const a = sin < 0 ? r : l
    const b = edge(((sin < 0 ? 1 : -1) * pitch) / 2, Math.min(w * 0.024, h * 0.05))
    const cast = sin < 0 ? b.x > a.x : b.x < a.x
    const plinth = Math.max(2, h * 0.0045)
    walls.push(
      <g key={slot}>
        {cast && <path d={face(a, b)} fill={dark ? '#151411' : sin < 0 ? '#a99b85' : '#c0b69f'} />}
        <path d={face(l, r)} fill={'url(#' + id + '-stone)'} />
        <path d={face(l, r)} className="slant" opacity={dark ? 0 : 1} fill={'url(#' + id + '-light)'} />
        <path d={face(l, r)} opacity={(1 - cos) * 0.45} fill={dark ? '#060505' : '#544634'} />
        <path
          d={'M' + l.x + ' ' + l.y + 'L' + r.x + ' ' + r.y}
          stroke={dark ? '#100f0d' : '#716757'}
          strokeOpacity=".7"
          strokeWidth={plinth}
        />
        {[1, 3, 7, 12].map((n) => (
          <path
            key={n}
            fill="#241b0b"
            opacity={n === 1 ? 0.18 : n === 3 ? 0.12 : 0.053}
            d={
              'M' +
              l.x +
              ' ' +
              l.y +
              'L' +
              r.x +
              ' ' +
              r.y +
              'l' +
              n * 0.13 +
              ' ' +
              n +
              'L' +
              (l.x + n * 0.13) +
              ' ' +
              (l.y + n) +
              'Z'
            }
          />
        ))}
      </g>,
    )
  }
  return (
    <>
      <svg
        className="sculpture"
        aria-hidden
        width={w}
        height={h}
        viewBox={'0 0 ' + w + ' ' + h}
        preserveAspectRatio="none"
      >
        <defs>
          <radialGradient id={id + '-stone'} cx=".51" cy=".5" r=".76">
            <stop stopColor={dark ? '#96774f' : '#fbf7ec'} />
            <stop offset=".81" stopColor={dark ? '#221f1d' : '#e7e1d4'} />
            <stop offset="1" stopColor={dark ? '#141412' : '#c6b9a1'} />
          </radialGradient>
          <linearGradient id={id + '-light'} x1="0%" y1="12%" x2="100%" y2="78%">
            {[0.18, 0.19, 0.28, 0.29, 0.31, 0.32, 0.48, 0.49, 0.52, 0.53, 0.64, 0.65].map((x, i) => (
              <stop
                key={x}
                offset={x}
                stopColor="#fffde9"
                stopOpacity={i % 4 === 1 || i % 4 === 2 ? 0.62 : 0}
              />
            ))}
          </linearGradient>
        </defs>
        {walls}
      </svg>
      <div className="dapple">
        <BranchShade />
      </div>
    </>
  )
}
