import { memo, useId } from 'react'
import { Moon } from './Night'
import './dialHorizon.css'

// A tiny, imaginary constellation on either side of the moon. The moon
// itself uses the same date estimate as the old dial.
const stars = [
  [
    [8, 33],
    [31, 38],
    [50, 18],
    [65, 34],
    [88, 27],
  ],
  [
    [8, 29],
    [23, 20],
    [46, 36],
    [68, 33],
    [88, 21],
  ],
  [
    [9, 38],
    [26, 27],
    [50, 30],
    [69, 13],
    [88, 22],
  ],
  [
    [8, 21],
    [32, 32],
    [48, 22],
    [71, 28],
    [88, 17],
  ],
]
export const DateMoon = memo(function DateMoon({
  day,
  season,
  high,
}: {
  day: string
  season: number
  high: boolean
}) {
  return (
    <div className={'lunar-crown' + (high ? ' high' : '')}>
      <svg viewBox="0 0 250 56" fill="none" aria-hidden>
        <path
          d="M6 40Q117 6 241 40M16 10Q120 47 235 9"
          stroke="currentColor"
          strokeOpacity=".29"
          strokeWidth=".65"
        />
        {[season, (season + 1) % 4].map((index, side) => (
          <g key={side + '-' + index} transform={side ? 'translate(250 0) scale(-1 1)' : undefined}>
            <polyline
              className="night-pencil"
              points={stars[index].join(' ')}
              stroke="currentColor"
              strokeOpacity=".68"
              strokeWidth=".9"
              pathLength="1"
            />
            {stars[index].map(([x, y], i) =>
              i === 2 ? (
                <path
                  key={i}
                  transform={'translate(' + x + ' ' + y + ')'}
                  fill="currentColor"
                  d="M0-7Q1-1 6 0Q1 1 0 7Q-1 1-6 0Q-1-1 0-7Z"
                />
              ) : (
                <circle key={i} cx={x} cy={y} r={i === 3 ? 2 : 1.35} fill="#ffebc0" />
              ),
            )}
          </g>
        ))}
      </svg>
      <Moon day={day} />
    </div>
  )
})

function Cottage({ light }: { light: string }) {
  return (
    <>
      <path d="M-68 4q18-3 25-7t42-4q40 2 65 8l-66 1Z" fill="#152135" />
      <path
        d="M-34-4l1-6-8 1 6-10-4 1 6-10-3 1 5-13 6 12-3-1 6 11-4-1 4 8-8 1v6M-49 0v-7l-6 1 6-8-3 1 5-13 6 12-3-1 6 8h-8v6"
        fill="#182438"
      />
      <path d="M-22 -3v-20l13-13 36 13v18Z" fill="#3a2d34" />
      <path d="M-22 -3v-20l13-13 13 13v19Z" fill="#80554b" />
      <path d="M12-31v-12h5v13ZM-27-21l17-17 26 1 16 15-27-1-14-13-15 16Z" fill="#211e2d" />
      <path
        d="M-25-21l16-16 25 1 14 14M-9-37 5-23"
        fill="none"
        stroke="var(--roof-light)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M-12-5v-11h6v11" fill="#231e2b" />
      <g className="night-window">
        <ellipse cx="0" cy="-14" rx="56" ry="29" fill={light} opacity=".5" />
        <path d="M-18-18h4v6h-4ZM-4-18h4v6h-4ZM7-18h6v9H7ZM17-18h6v9h-6Z" fill="#ffcd71" />
        <circle cx="-9" cy="-25" r="2.8" fill="#ffe9a6" />
        <path d="M7-15h6m-3-3v9m7-6h6m-3-3v9" stroke="#723827" strokeWidth=".9" />
      </g>
      <path d="M32-5q1-12 8-13 7 2 7 13M39-4q5-6 10-6t9 7" fill="#192336" />
      <path d="M-70 1q54-10 108-7l34 6Z" fill="#101b2b" />
    </>
  )
}

function Swing() {
  return (
    <>
      <path d="M-65-2Q-15-10 2-8T66-3L13 2Z" fill="#142338" />
      <path
        d="M11-5Q18-21 12-30L-31-37L-37-43L-31-39L-13-37L-21-49L-10-37L9-34L5-45L-8-56L7-47L7-59L10-45L16-31L21-43L17-55L23-45L31-58L24-42L22-35L41-46L37-55L43-47L52-53L42-44L40-36L39-42L21-30Q16-23 22-6Z"
        fill="#131e2d"
      />
      <g className="night-swing" fill="none" stroke="#f6d799" strokeWidth="1.2">
        <path d="M-26-37v24m11-23v23" />
        <path d="M-29-13q9 2 17 0" strokeWidth="2.7" />
      </g>
      <path
        className="night-bough"
        fill="var(--leaf)"
        d="M-38-40q-8-4 1-9-4-6 7-8 0-7 15-5 4-7 14-5 4-6 14-3 7-4 11 1 10-2 12 6 12-1 13 6 13-2 11 4 8 12-6 14-8 6-14-1-8 5-14-1l-4-4q-4 7-15 2-5 6-18-2-5 7-11 4-11 5-16 1Z"
      />
      <path
        className="night-bough"
        fill="var(--roof-light)"
        opacity=".4"
        d="M-41-46q-1-7 8-8 1-7 10-7-7 2-4 5-9 0-14 10ZM-15-61q0-6 12-5 6-7 16-4-10 1-13 7-10-3-15 2ZM26-70q8-1 11 7 11 0 11 7-5-6-13-5Z"
      />
      <path d="M-3-6l-4-8 6 6-1-7 4 7 6-12-3 11 6-5-2 8M35-4l-3-7 8 4 4-10-1 12 10-5-4 5Z" fill="#132034" />
      <g fill="var(--leaf-tip)">
        <circle cx="5" cy="-58" r="2.5" />
        <circle cx="40" cy="-49" r="1.8" />
        <circle cx="-34" cy="-47" r="2" />
        <circle cx="24" cy="-54" r="1.5" />
        <circle cx="-3" cy="-48" r="1.8" />
        <g transform="translate(-33 -42)">
          <path className="night-leaf" d="M-4 1Q-2-4 4-1Q1 4-4 1Z" />
        </g>
      </g>
    </>
  )
}

// Place the school and the swing on the very same circle as the moving dates.
// Shapes are local to the tangent, so they keep their proportions on rotation.
export const DialHorizon = memo(function DialHorizon({
  width,
  radius,
  gap,
}: {
  width: number
  radius: number
  gap: number
}) {
  const id = useId()
  const light = 'url(#' + id + 'light)'
  // Leave enough room for all five proofs on medium-width tablets.
  const inset = Math.min(width * 0.31, Math.max(258, width * 0.213))
  const step = Math.asin(inset / radius)
  const size = Math.min(gap * 0.83, width * 0.103, 87) / 71
  const place = (angle: number) =>
    'rotate(' + (angle * 180) / Math.PI + ' 0 ' + radius + ') translate(0 -5) scale(' + size + ')'
  const edge = width / 2
  const rise = radius - Math.sqrt(radius ** 2 - edge ** 2) - 5
  return (
    <g className="dial-horizon">
      <defs>
        <radialGradient id={id + 'light'}>
          <stop stopColor="#ffd477" />
          <stop offset=".29" stopColor="#ff9632" stopOpacity=".62" />
          <stop offset="1" stopColor="#ff942f" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + 'land'} x2="0" y2="1">
          <stop stopColor="#10192c" />
          <stop offset="1" stopColor="#112038" stopOpacity=".15" />
        </linearGradient>
      </defs>
      <path
        d={
          'M' +
          -edge +
          ' ' +
          rise +
          'A' +
          radius +
          ' ' +
          radius +
          ' 0 0 1 ' +
          edge +
          ' ' +
          rise +
          'V' +
          (rise + 230) +
          'H' +
          -edge +
          'Z'
        }
        fill={'url(#' + id + 'land)'}
      />
      <g transform={place(-step)}>
        <ellipse cx="3" cy="-8" rx="150" ry="67" fill={light} opacity=".19" />
        <Cottage light={light} />
      </g>
      <g transform={place(step)}>
        <Swing />
        {[
          [32, -26],
          [-47, -23],
          [-10, -16],
          [65, -38],
        ].map(([x, y], i) => (
          <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
            <g className="night-firefly" style={{ animationDelay: -2.3 * i + 's' }}>
              <circle r="10" fill={light} opacity=".55" />
              <circle r="1.55" fill="#ffeca2" />
            </g>
          </g>
        ))}
      </g>
      <circle cy="-10" r="26" fill={light} opacity=".5" />
    </g>
  )
})
