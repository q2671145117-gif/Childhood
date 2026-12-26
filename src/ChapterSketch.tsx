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
