export function Camera() {
  return (
    <svg
      aria-hidden="true"
      width="64"
      height="54"
      viewBox="0 0 64 54"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g transform="rotate(-7 31 30)">
        <path d="M8 19Q4 19 5 26L6 43Q6 48 12 47Q31 46 51 47Q56 47 55 42L55 24Q56 18 51 19L40 19L37 12Q31 11 23 12L19 19Q12 18 8 19Z" />
        <path d="M11 17V14H16V17M29 24C17 25 18 42 30 42C43 42 42 22 29 24ZM26 32Q26 29 30 28M46 25h2" />
      </g>
      <path d="M44 10L46 4M51 13L57 8M55 18L61 17" stroke="var(--sun,#ffd564)" />
    </svg>
  )
}

// Stroke lengths and pauses differ across the five glyphs. Treat each
// pen lift separately so, for example, the short dots in 镜 do not appear
// as soon as the first 小 starts.
function Pen({ d, at, over }: { d: string; at: number; over: number }) {
  const strokes = d.split('M').slice(1)
  return strokes.map((stroke, i) => (
    <path
      key={i}
      pathLength="1"
      d={'M' + stroke}
      style={{
        animationDelay: at + (over * i) / strokes.length + 's',
        animationDuration: Math.min(0.38, (over / strokes.length) * 2 + 0.13) + 's',
      }}
    />
  ))
}

// A hand-drawn, monoline masthead. Each character has its own baseline and rhythm.
export function Title() {
  return (
    <h1 className="mast" aria-label="小小的镜头 Childhood in Light">
      <svg
        viewBox="0 0 538 144"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <g strokeWidth="7">
          <g transform="translate(0 10) rotate(-6 50 65)">
            <Pen
              at={0.22}
              over={0.22}
              d="M53 20Q54 65 51 97Q50 110 33 95M25 56Q18 71 6 82M77 51Q86 63 96 76"
            />
          </g>
          <g transform="translate(112 18) scale(.85) rotate(6 50 52)">
            <Pen
              at={0.45}
              over={0.22}
              d="M48 21Q53 86 49 101Q46 106 33 95M21 56Q14 73 3 83M76 50Q92 65 95 73"
            />
          </g>
          <g transform="translate(210 16) rotate(-7 42 57)">
            <Pen
              at={0.65}
              over={0.31}
              d="M24 22L12 41M6 43Q8 70 6 94M8 43Q43 33 40 43L36 91M9 67L33 61M8 90Q22 85 36 86M65 15Q59 32 45 49M58 34Q94 22 94 31Q92 79 80 103Q77 109 62 96M55 54L67 66"
            />
          </g>
          <g transform="translate(317 8) rotate(-3 46 61)" strokeWidth="6.2">
            <Pen
              at={0.94}
              over={0.48}
              d="M21 26Q14 43 3 52M17 37L34 33M13 55L29 51M5 74L35 66M21 55Q17 80 18 99L37 83M63 16L69 24M43 36L88 28M53 39L58 46M79 33L71 47M37 54Q65 48 97 45M48 61L49 85M49 62Q86 51 85 58L82 79M51 72L80 67M49 84L82 78M59 85Q54 100 35 110M72 84Q66 106 79 105Q97 105 100 94"
            />
          </g>
          <g transform="translate(433 7) rotate(5 50 70)">
            <Pen
              at={1.36}
              over={0.29}
              d="M19 28L30 37M10 49L24 58M2 78Q51 65 93 64M62 18Q72 91 13 112M62 84Q77 96 91 109"
            />
          </g>
        </g>
        <g className="mast-rays" stroke="#ffda6d" strokeWidth="5.5">
          <Pen at={1.65} over={0.14} d="M524 40L534 33M516 27L521 12M502 19L501 6" />
        </g>
      </svg>
      <span>
        Childhood in Light
        <svg viewBox="0 0 142 12" aria-hidden="true">
          <path
            pathLength="1"
            d="M2 8Q75 -1 139 6Q87 5 35 10"
            fill="none"
            stroke="#ffdb72"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </svg>
      </span>
    </h1>
  )
}
