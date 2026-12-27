import { memo, useId } from 'react'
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
const contactShadows = [
  [1, 0.18],
  [3, 0.12],
  [7, 0.053],
  [13, 0.053],
  [22, 0.024],
]
const windowLight = [0.08, 0.11, 0.25, 0.273, 0.29, 0.311, 0.51, 0.53, 0.57, 0.58, 0.738, 0.75].map(
  (x, i) => (
    <stop
      key={x}
      offset={x}
      stopColor="var(--hall-ray)"
      stopOpacity={i % 4 === 1 || i % 4 === 2 ? 0.76 - i * 0.022 : 0}
    />
  ),
)
function face(a: Edge, b: Edge) {
  return 'M' + a.x + ' 0H' + b.x + 'V' + b.y + 'L' + a.x + ' ' + a.y + 'Z'
}
// Project the feet of the walls from the very same circle and eye as the
// photograph transforms. Only the prints require full-resolution 3D layers.
export const ExhibitSpace = memo(function ExhibitSpace(s: Space) {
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
    const plinth = Math.max(2, h * 0.0065)
    const skirting = 'M' + l.x + ' ' + l.y + 'L' + r.x + ' ' + r.y
    walls.push(
      <g key={slot}>
        {cast && <path d={face(a, b)} fill={dark ? '#121313' : sin < 0 ? '#b6a68c' : '#e1d1b4'} />}
        <path d={face(l, r)} fill={'url(#' + id + '-stone)'} />
        <path d={face(l, r)} className="slant" opacity={dark ? 0 : 1} fill={'url(#' + id + '-light)'} />
        <path d={face(l, r)} opacity={(1 - cos) * 0.48} fill={dark ? '#060505' : '#59452f'} />
        <path d={skirting} stroke={dark ? '#161514' : '#aa9a83'} strokeWidth={plinth} />
        <path
          d={skirting}
          stroke="#fff8dc"
          strokeOpacity={dark ? 0.08 : 0.53}
          transform={'translate(0 ' + -plinth / 2 + ')'}
        />
        <path
          d={skirting}
          stroke="#21170b"
          strokeOpacity=".44"
          transform={'translate(0 ' + plinth / 2 + ')'}
          strokeWidth={Math.max(1, plinth * 0.4)}
        />
        {contactShadows.map(([n, opacity]) => (
          <path
            key={n}
            fill="#241b0b"
            opacity={opacity}
            d={skirting + 'l' + n * 0.68 + ' ' + n + 'L' + (l.x + n * 0.68) + ' ' + (l.y + n) + 'Z'}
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
          <radialGradient id={id + '-stone'} cx=".47" cy=".53" r=".71">
            <stop stopColor={dark ? '#554c3e' : '#f9f4e9'} />
            <stop offset=".58" stopColor={dark ? '#35312c' : '#e5decf'} />
            <stop offset="1" stopColor={dark ? '#151719' : '#bcb3a1'} />
          </radialGradient>
          {/* A single bank of high windows casts light across the entire room.
              A print passes through a shaft as we turn, without moving the sun. */}
          <linearGradient
            id={id + '-light'}
            gradientUnits="userSpaceOnUse"
            x1={0}
            y1={eye}
            x2={w * 0.84}
            y2={eye - Math.min(w * 0.4, h * 0.5)}
          >
            {windowLight}
          </linearGradient>
        </defs>
        {walls}
      </svg>
      <div className="dapple" aria-hidden>
        <BranchShade />
        <BranchShade />
      </div>
    </>
  )
})
