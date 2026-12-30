// Small marginal drawings explain the viewing modes before opening a room.
// Each illustration uses only local geometry, without requesting a photograph.
const sun = '#e9a439',
  ink = '#486b62',
  water = '#b7d6cd'
const paper = '#fffef8'
function Print({
  x,
  y,
  w,
  h,
  turn = 0,
  warm = false,
}: {
  x: number
  y: number
  w: number
  h: number
  turn?: number
  warm?: boolean
}) {
  return (
    <g transform={'translate(' + x + ' ' + y + ') rotate(' + turn + ' ' + w / 2 + ' ' + h / 2 + ')'}>
      <rect x=".8" y="1.1" width={w} height={h} fill="#443421" opacity=".13" stroke="none" />
      <rect width={w} height={h} fill={paper} />
      <svg
        x="1.5"
        y="1.5"
        width={w - 3}
        height={h - 3}
        viewBox="0 0 26 20"
        preserveAspectRatio="xMidYMid slice"
        stroke="none"
      >
        <rect width="26" height="20" fill={warm ? '#fff0cc' : '#dff0ee'} />
        <circle cx="17" cy="6.5" r="3.1" fill={sun} />
        <path d="M-3 8Q5 5 13 11T30 9V25H-3Z" fill={warm ? '#eac587' : water} />
        <path d="M-2 16Q6 19 16 12T28 13V22H-2Z" fill={warm ? '#b87953' : '#6e9585'} />
      </svg>
    </g>
  )
}

function lines(scene: string) {
  switch (scene) {
    case 'screening':
      return (
        <>
          <path d="M24 23 59 6v31L24 27z" fill="#ffdf86" stroke="none" opacity=".72" />
          <rect x="31" y="6" width="30" height="28" rx="1" fill={paper} />
          <path d="M31 25q6-7 14-6t16-6v20H31z" fill={water} stroke="none" />
          <path d="M28 5h35M28 35h35M12 30l-5 10m9-10 7 10M16 32v7" />
          <circle className="ink-sway" cx="52" cy="13" r="4" fill={sun} stroke="none" />
          <rect x="4" y="19" width="19" height="12" rx="2" fill={ink} />
          <path d="m22 23 5-2v8l-5-2z" fill={sun} />
          {[8, 19].map((x) => (
            <g key={x} className="ink-orbit">
              <circle cx={x} cy="14" r="5" fill={paper} />
              <path d={'M' + (x - 3) + ' 14h6m-3-3v6'} />
            </g>
          ))}
          <path d="M38 31q2-8 7-10t2-7q10 5 0 10l-5 7" fill={paper} stroke="none" />
        </>
      )
    case 'map':
      return (
        <>
          <path d="M6 11 23 4 42 10 60 3 60 33 42 40 23 34 6 41Z" fill={paper} />
          <path d="M23 5 42 11V39L23 33Z" fill="#e9dfc7" stroke="none" />
          <path d="M7 30Q14 19 23 22T39 26Q51 28 59 13V32L42 39 23 33 7 40Z" fill={water} stroke="none" />
          <path d="M23 4V34M42 10V40" opacity=".36" />
          <path
            d="M11 30Q12 12 23 15C27 16 30 23 35 24Q42 26 48 17"
            strokeDasharray="2 3"
            strokeWidth="1.45"
          />
          <circle cx="11" cy="30" r="2" fill={sun} />
          <g className="ink-move">
            <path d="M48 19Q37 6 48 5 59 6 48 19Z" fill="#ce6647" />
            <circle cx="48" cy="10.5" r="2.2" fill={paper} stroke="none" />
          </g>
        </>
      )
    case 'teacher':
      return (
        <>
          <path d="M1 2L15 7H51L65 2M1 42L15 36H51L65 42M15 7V36M51 7V36" opacity=".53" />
          <path fill="#e4c18a" d="M2 12L10 14V29L2 31ZM64 12L56 14V29L64 31Z" />
          <g className="ink-move">
            <Print x={19} y={12} w={28} h={20} />
          </g>
        </>
      )
    case 'single':
      return (
        <>
          <Print x={1} y={13} w={13} h={18} turn={-4} warm />
          <Print x={52} y={13} w={13} h={18} turn={4} warm />
          <g className="ink-move">
            <Print x={16} y={8} w={34} h={27} />
          </g>
        </>
      )
    case 'spreads':
      return (
        <>
          <Print x={6} y={6} w={28} h={33} />
          <g className="ink-move">
            <Print x={37} y={6} w={23} h={15} warm />
            <Print x={37} y={24} w={23} h={15} />
          </g>
        </>
      )
    case 'kids':
      return (
        <>
          <path d="M0 6Q34 13 66 5" />
          <g className="ink-sway">
            <Print x={9} y={11} w={24} h={25} turn={9} />
            <Print x={36} y={10} w={21} h={21} turn={-6} warm />
            <path stroke="#b47b3d" strokeWidth="2.4" d="M22 6l-1 7M45 6l1 7" />
          </g>
        </>
      )
    case 'wall':
      return (
        <>
          <path d="M6 4h54M6 16h54M6 28h54M6 40h54M15 0v43M27 0v43M39 0v43M51 0v43" opacity=".18" />
          <Print x={10} y={5} w={25} h={30} turn={-8} />
          <g className="ink-sway">
            <Print x={35} y={12} w={22} h={25} turn={10} warm />
          </g>
          <path stroke={sun} strokeWidth="3.4" d="M15 6l11 -2M42 11l9 2" />
        </>
      )
    case 'colors':
      return (
        <>
          <Print x={6} y={8} w={28} h={27} />
          {[water, ink, '#bd7043', sun].map((fill, i) => (
            <circle
              className="ink-dab"
              key={fill}
              cx={43 + (i % 2) * 11}
              cy={15 + Math.floor(i / 2) * 12}
              r="4.5"
              fill={fill}
              stroke="none"
              style={{ animationDelay: i * 0.08 + 's' }}
            />
          ))}
        </>
      )
    case 'passage':
      return (
        <>
          <g className="ink-orbit">
            <ellipse
              cx="33"
              cy="22"
              rx="32"
              ry="12"
              transform="rotate(-23 33 22)"
              stroke={sun}
              strokeDasharray="2 2"
            />
            <Print x={3} y={24} w={13} h={11} turn={12} warm />
            <Print x={50} y={8} w={13} h={11} turn={-8} warm />
          </g>
          <Print x={18} y={11} w={30} h={22} />
        </>
      )
    case 'dates':
      return (
        <>
          <path d="M1 39Q34 20 65 39M33 31v7" />
          <g className="ink-orbit">
            <Print x={2} y={14} w={15} h={16} turn={-21} />
            <Print x={49} y={14} w={15} h={16} turn={21} />
            <Print x={19} y={6} w={28} h={21} warm />
          </g>
          <circle cx="33" cy="32" r="1.9" stroke="none" fill={sun} />
        </>
      )
    case 'train':
      return (
        <>
          <circle cx="47" cy="12" r="6" fill={sun} stroke="none" />
          <path d="M2 25Q18 6 37 23Q48 14 65 23V34H2Z" fill={water} stroke="none" />
          <path d="M1 35H65M17 39H51" opacity=".62" />
          <g className="ink-move">
            <path fill={paper} d="M5 19H42Q54 19 60 30V31H5Z" />
            <path fill={ink} d="M5 28H58L60 31H5Z M44 21H50L55 25H44Z" stroke="none" />
            <path
              d="M14 21V25M21 21V25M28 21V25M35 21V25"
              stroke={ink}
              strokeWidth="4"
              strokeLinecap="butt"
            />
            <path d="M10 33h5m21 0h5" strokeWidth="2" />
          </g>
        </>
      )
    case 'growth':
      return (
        <g transform="rotate(6 32 22)">
          <path fill={paper} d="M14 7Q14 4 18 4H50V38H17Q14 38 14 35Z" />
          <path fill={ink} d="M14 5Q14 2 18 2H50V35H17Q14 35 14 38Z" />
          <path d="M18 3V34" stroke={water} />
          <Print x={23} y={7} w={22} h={17} warm />
          <path stroke={water} d="M29 28H39" />
          <path fill={sun} d="M23 36H28V43L25.5 41L23 43Z" stroke="none" />
        </g>
      )
    case 'future':
      return (
        <g transform="rotate(-6 33 22)">
          <path d="M6 5H60V39H6Z" fill={paper} />
          <path d="M6 5L33 25L60 5" fill="#fff0cc" />
          <path d="M6 39L28 22M60 39L38 22" />
          <circle cx="33" cy="24" r="5.6" fill="#b56443" stroke="none" />
          <path stroke={paper} d="M30 24Q30 27 33 26T36 23T33 22T30 24M33 17V21M28 18L30 21M38 18L36 21" />
        </g>
      )
    case 'calendar':
      return (
        <>
          <rect x="13" y="6" width="40" height="32" rx="2" fill={paper} />
          <path d="M13 14H53M22 3v6M44 3v6" />
          {Array.from({ length: 15 }, (_, i) => (
            <circle
              key={i}
              cx={19 + (i % 5) * 7}
              cy={19 + Math.floor(i / 5) * 7}
              fill={i === 8 ? sun : ink}
              r={i === 8 ? 3.5 : 1.3}
              stroke="none"
              className={i === 8 ? 'ink-dab' : ''}
            />
          ))}
        </>
      )
    case 'year':
      return (
        <>
          <g className="ink-sway">
            <rect x="10" y="5" width="34" height="34" strokeWidth="2" strokeDasharray="2 2" fill={paper} />
            <Print x={13} y={8} w={28} h={22} />
            <path d="M22 34h10" />
          </g>
          <g stroke="#b56443">
            <circle cx="47" cy="25" r="10" />
            <circle cx="47" cy="25" r="7.5" strokeDasharray="1 1" />
            <path d="M39 24q8 -4 16 0t12 0m-28 3q8 -4 16 0t12 0" />
          </g>
        </>
      )
    default:
      return (
        <g className="ink-move">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Print
              key={i}
              x={5 + (i % 3) * 19}
              y={6 + Math.floor(i / 3) * 17}
              w={16}
              h={14}
              warm={i % 2 === 1}
            />
          ))}
        </g>
      )
  }
}
export default function ChapterSketch({ path }: { path: string }) {
  return (
    <svg
      className="chapter-sketch"
      viewBox="0 0 66 44"
      aria-hidden
      fill="none"
      stroke="#685d47"
      strokeWidth=".9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {lines(path.split('/').at(-1)!)}
    </svg>
  )
}
