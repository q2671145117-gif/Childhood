import { memo } from 'react'
import './menuFilm.css'

// Six painted negatives. The same strip is usable before the catalogue has
// arrived and on a metered connection. No portrait or image URL is involved.
const skies = [
  ['#175995', '#6bbadd', '#ffebbc'],
  ['#1a4747', '#8ba556', '#ffe5a0'],
  ['#36a7bd', '#97dece', '#ffefbb'],
  ['#172340', '#385579', '#ffb47b'],
  ['#b76350', '#eeaa68', '#ffe9b1'],
  ['#614565', '#ea8270', '#ffde89'],
]

function Wash({ id, colors, shine }: { id: string; colors: string[]; shine?: boolean }) {
  const stops = colors.map((c, i) => <stop key={i} offset={i / (colors.length - 1)} stopColor={c} />)
  return shine ? (
    <radialGradient id={id} cx=".35" cy=".28" r=".75">
      {stops}
    </radialGradient>
  ) : (
    <linearGradient id={id} x1=".48" x2=".57" y2="1">
      {stops}
    </linearGradient>
  )
}
const fleck = 'M-1.2 0 0-1.6 1.2 0 0 1.6Z'
// Keeping all the small paint marks in one path avoids a large SVG tree.
function specks(n: number, seed: number, y: number, depth: number, s = 1) {
  function random() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  return Array.from({ length: n }, () => {
    const x = Math.round(random() * 118 - 8),
      top = Math.round(random() * depth + y),
      d = Math.floor(random() * s + 1)
    return 'M' + x + ' ' + top + 'l' + d + ' -1 1 ' + d + ' -' + d + ' 1Z'
  }).join('')
}
function Light({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g fill="#fff9c8">
      <circle cx={x} cy={y} r={r * 3.5} opacity=".08" />
      <circle cx={x} cy={y} r={r * 2.25} opacity=".12" />
      <circle cx={x} cy={y} r={r * 1.3} opacity=".23" />
      <circle cx={x} cy={y} r={r} />
    </g>
  )
}

function Cloud({ x, y, k = 1 }: { x: number; y: number; k?: number }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ') scale(' + k + ')'}>
      <path
        fill="#e6e9d7"
        d="M-7 4Q-4 0 2 0Q1-6 8-7Q8-14 17-13Q21-26 35-23Q44-22 45-13Q52-13 53-6Q63-6 64-1L74 2L61 5Z"
      />
      <path fill="#fffdf0" d="M-7 4L13 0Q8-10 23-10Q24-24 37-22Q22-28 17-13Q8-15 8-7Q2-6 2 0Z" />
      <path fill="#adcdd5" d="M16 5Q16 0 24-1Q30-13 39-7Q45-8 47-3Q57-2 55 1L80 5Z" />
    </g>
  )
}

function Daybreak() {
  return (
    <>
      <Light x={75} y={29} r={6} />
      <path fill="#fff5cd" opacity=".2" d="M76 28-7 58V96ZM76 28 32 148H4ZM76 28 54 152H62Z" />
      <g className="mf-cloud">
        <Cloud x={59} y={78} k={1.06} />
        <Cloud x={-17} y={49} k={0.59} />
        <Cloud x={-28} y={88} k={1.3} />
      </g>
      <path
        fill="none"
        d="M-6 76C21 81 42 64 19 62C0 60 7 77 33 65"
        stroke="#fffae5"
        strokeWidth=".9"
        strokeDasharray="2 3"
      />
      <g className="mf-flight">
        <path fill="#e6dcc4" d="M20 55 81 44 42 76 39 64Z" />
        <path fill="#fffef4" d="M20 55 81 44 39 64ZM81 44 60 75 44 66Z" />
        <path fill="#9fb5b6" d="M42 76 39 64 81 44 45 66Z" />
        <path fill="#e7c47a" d="M45 66 60 75 51 69 42 76Z" />
        <path d="M54 71 67 57" fill="none" stroke="#f1cb6f" strokeWidth=".85" />
      </g>
      <path d="M-5 92Q30 91 58 85T110 86V140H-5Z" fill="#639f8b" />
      <path d="M-5 105Q46 88 106 92L110 130H-5Z" fill="#a9c455" />
      <path d="M-2 95Q32 98 110 121V134H-5Z" fill="#548445" />
      <path d={specks(54, 4, 101, 27, 2)} fill="#fbd554" />
      <path d={specks(38, 409, 106, 26, 3)} fill="#fffae6" />
    </>
  )
}
function Camera() {
  return (
    <>
      <defs>
        <Wash id="mf-brass" colors={['#f9ce86', '#fff1c5', '#b17a3c']} />
        <Wash id="mf-lens" shine colors={['#9ad1b5', '#32736d', '#16383a', '#081c22']} />
      </defs>
      <Light x={68} y={32} r={8} />
      <path
        d="M-4-1H109V56L99 50L88 26L81 29L72 17L63 25L57 22L48 31L30 32L33 54L19 56L12 92L-4 105Z"
        fill="#183b34"
      />
      <path d="M6 98Q8 69 15 0M102 87Q87 48 96-2" fill="none" stroke="#3e462a" strokeWidth="8" />
      <g className="mf-canopy">
        <path d={specks(69, 304, 7, 27, 6)} fill="#72943e" />
        <path d={specks(47, 81, 21, 22, 4)} fill="#b0bc57" opacity=".77" />
        <path d={specks(20, 173, 29, 19, 4)} fill="#fee991" />
      </g>
      <path d="M75 22 -6 74V118L83 19ZM72 18 47 115 71 93 77 21Z" fill="#fff7b1" opacity=".23" />
      <path d="M-5 97 27 87 107 82V132H-4Z" fill="#8f502c" />
      <path d="M-5 94 108 80V94L-5 111Z" fill="#d89a50" />
      <path
        d="M0 114 47 106M67 102 102 96M9 121 86 109"
        fill="none"
        stroke="#ffce77"
        strokeWidth="1.5"
        opacity=".7"
      />
      <g transform="rotate(-7 50 72)">
        <ellipse cx="49" cy="94" rx="39" ry="5" fill="#502816" opacity=".7" />
        <path
          d="M18 65C-6 62 5 83 20 91S54 112 22 131M83 59Q97 74 84 99T91 125"
          fill="none"
          stroke="#56351c"
          strokeWidth="4"
        />
        <rect x="20" y="45" width="14" height="9" rx="2" fill="#1c2824" />
        <path d="M39 55 45 42H65L71 55" fill="url(#mf-brass)" />
        <path d="M51 45h11v5H51zM69 50h9v5h-9z" fill="#3f3b27" />
        <rect x="15" y="52" width="70" height="42" rx="5" fill="url(#mf-brass)" />
        <path d="M15 63H85V90H15Z" fill="#22312a" />
        <path d="M18 64H35V89H18Z" fill="#594937" />
        <path d="M20 55h10v5H20z" fill="#244337" />
        <path d="M21 56h5v1H21Z" fill="#fff6c4" />
        <circle cx="55" cy="73" r="19" fill="#0c2020" stroke="#e4c486" strokeWidth="2" />
        <circle cx="55" cy="73" r="15" fill="url(#mf-lens)" stroke="#8c8864" />
        <circle cx="56" cy="74" r="7" fill="#101f29" />
        <circle cx="51" cy="67" r="3.3" fill="#fff9e8" opacity=".8" />
        <path className="mf-glint" d="M67 52 68 60 75 62 68 63 67 71 66 63 59 62 66 60Z" fill="#fffadb" />
      </g>
    </>
  )
}
function Kite() {
  return (
    <>
      <path fill="#ffedac" opacity=".51" d="M0 45Q30 32 107 36Q32 41 0 55Z" />
      <g opacity=".91" className="mf-cloud">
        <Cloud x={-12} y={70} k={0.65} />
        <Cloud x={60} y={87} k={0.87} />
      </g>
      <path
        fill="#306265"
        d="M32 32q4-3 7 0 0-3 6-4-5 2-6 6-3-3-7-2ZM15 44q3-4 6-3 2-4 6-4-4 1-6 6-1-2-6 1Z"
      />
      <g className="mf-kite">
        <path d="M54 71C40 84 59 93 33 101Q11 105-5 80" fill="none" stroke="#866644" />
        <path d="m38 49 22-19 13 22-20 23Z" fill="#ed6336" />
        <path d="m38 49 22-19-3 20Z" fill="#ffe666" />
        <path d="m57 50 16 2-20 23Z" fill="#ffc431" />
        <path d="m38 49q15-4 35 3M60 30 53 75" fill="none" stroke="#963a27" strokeWidth=".92" />
        <path d="M43 75 56 86 59 80 44 82ZM43 95 54 96 53 89 41 89Z" fill="#d94e38" />
      </g>
      <path fill="#6fa267" d="M-3 100 15 93 24 92 43 100 61 99 88 90 110 91V136H-3Z" />
      <path fill="#248477" d="M-4 119Q58 111 77 98T104 75V138H-6Z" />
      <path stroke="#436f48" strokeWidth="2" d="M21 138 17 80M63 135 73 95M85 123V75" />
      <g transform="translate(17 81)">
        <g className="mf-pin">
          <path d="M0 0Q-6-4-12-10Q-16 2 0 0M0 0Q6 4 12 10Q16-2 0 0" fill="#ff7327" />
          <path d="M0 0Q4-6 10-12Q-2-16 0 0M0 0Q-4 6-10 12Q2 16 0 0" fill="#fff9da" />
          <path d="M0 0-9-8 1-12ZM0 0 9 8-1 12Z" fill="#f8bb2b" />
          <circle r="2.8" fill="#b13e23" />
        </g>
      </g>
      <path d={specks(36, 782, 104, 25, 4)} fill="#f8b826" />
      <path d={specks(20, 456, 109, 23, 3)} fill="#fffbea" />
    </>
  )
}

function NightTrain() {
  return (
    <>
      <path d={specks(43, 38, -1, 63)} fill="#ffeab3" opacity=".75" />
      <g className="mf-comet">
        <path d="M44 40 83 18 47 40Z" fill="#fff3c8" opacity=".71" />
        <path transform="translate(45 40) scale(2.2)" d={fleck} fill="#ffffd9" />
      </g>
      <circle cx="71" cy="38" r="17" fill="#ffdd9d" opacity=".11" />
      <path d="M75 26A13 13 0 1 0 84 46Q65 48 75 26" fill="#ffe19c" />
      <path d="M-2 60 11 57 21 61 27 60 31 63 38 62 63 68 76 61 98 58 108 60V131H-3Z" fill="#596989" />
      <path d="M-4 64 11 61 36 69 43 67 64 74 102 63V131H-3Z" fill="#2b4866" />
      <path d="M-4 73Q32 85 109 71V130H-5Z" fill="#496081" />
      <path d={specks(21, 52, 68, 6)} fill="#ffd075" />
      <path
        d="M51 107h10m-6 9h13m-22-6h7m-31-1h6m31-17h7m-52 30h22m32-6h8"
        stroke="#c88e77"
        strokeWidth="1.65"
        opacity=".74"
      />
      <path
        d="M-4 80H108V114C105 87 77 83 76 117H72C71 83 37 78 34 114H30C28 84 6 79-4 108Z"
        fill="#172b41"
      />
      <path d="M0 80H105" stroke="#ef9552" strokeWidth="2" />
      <g className="mf-train">
        <g fill="#ffc799" opacity=".47" className="mf-smoke">
          <circle cx="64" cy="58" r="3.5" />
          <circle cx="58" cy="55" r="4" />
          <circle cx="51" cy="55" r="5" />
          <circle cx="40" cy="50" r="6" opacity=".65" />
          <circle cx="31" cy="51" r="7" opacity=".52" />
        </g>
        <path fill="#fbd67b" opacity=".29" d="M70 72 119 58V80H72Z" />
        <path d="M-44 66H50V61H60V68H66V64H70V68H73V79H-44Z" fill="#102136" />
        <path d="M-44 68H46V73H-44ZM52 64H58V71H52ZM70 70H74V74H70Z" fill="#ffdb7b" />
        <path d="M6 67V74m7-7V74m7-7V74m7-7V74m7-7V74m7-7V74M26 67V76" stroke="#342c2b" strokeWidth="1.9" />
        <path d="M-35 76H69M49 61H61" stroke="#db5831" strokeWidth="2" />
        <circle cx="72" cy="72" r="5.2" fill="#ffcf53" opacity=".34" />
      </g>
      <path
        fill="#0c2133"
        d="M-1 78 4 54 7 65 5 64 9 74 6 73 14 96 20 81 29 102 24 100 33 117 46 107 54 118 86 102 94 87 92 88 100 58 110 130H-1Z"
      />
      <path d={specks(16, 791, 111, 24)} fill="#ffbd58" />
    </>
  )
}
function Book() {
  return (
    <>
      <defs>
        <Wash id="mf-leaf" colors={['#fdfbef', '#f2dcac', '#fcf4cd']} />
      </defs>
      <path d="M-1 3H110V45L61 31 0 45Z" fill="#7a3a38" opacity=".28" />
      <path d="M-3 0H18L69 128H28ZM42 0H62L115 124H99Z" fill="#fff6c8" opacity=".41" />
      <path d="M-4 76Q14 71 55 78T108 75V131H-5Z" fill="#b46646" />
      <path d="M4 105 96 93M20 120 78 112" stroke="#91412c" opacity=".6" />
      <g transform="rotate(5 48 80)">
        <path
          d="M6 93 17 64 52 70 88 60 94 92Q76 88 53 99Q31 91 6 95Z"
          fill="#2d4938"
          strokeWidth="3"
          stroke="#254738"
        />
        <path d="M8 92 16 60Q29 55 52 68Q66 54 86 55L93 91Q68 87 53 96Q27 88 8 92" fill="url(#mf-leaf)" />
        <path d="M52 68Q65 56 84 55L89 86Q64 87 53 96Z" fill="#dbb987" />
        <path d="M53 95Q70 83 89 86L82 53Q69 53 52 68" fill="#fff4d1" />
        <path
          d="M20 72Q36 70 47 75M20 78Q36 76 46 80M20 84Q34 81 40 84"
          stroke="#a5805a"
          strokeWidth="1.15"
          fill="none"
        />
        <path d="M65 86 67 105 71 101 75 104 72 85" fill="#cc4b31" />
        <path d="M53 96Q52 75 74 44L84 73Q67 81 53 96Z" fill="#f8dea7" />
        <path d="M53 96Q47 85 22 84L26 52Q45 54 52 68" fill="#fff6d9" />
        <path d="M31 59Q41 59 47 66L48 80 29 74Z" fill="#7ca598" />
        <circle cx="37" cy="67" r="4" fill="#fada74" />
      </g>
      <path
        className="mf-gold"
        fill="none"
        stroke="#fff4be"
        d="M11 50C8 34 28 34 26 42C22 55 11 29 45 35"
        strokeDasharray="2 3"
      />
      <g className="mf-butterfly">
        <g transform="translate(49 42) rotate(-21)">
          <path
            d="M0 0Q-28-22-16-3Q-17 12-1 3Q18 15 15-3Q24-28 0 0Z"
            fill="#264a59"
            stroke="#283640"
            strokeWidth="1.6"
          />
          <path
            fill="#5eb5c0"
            d="M-2 1Q-19-4-18-11Q-6-7-2 1M1 1Q7-10 15-13Q15-4 1 1M1 1Q16-4 10 5Q4 7 1 1M-2 2Q-6 7-13 4L-13 0Z"
          />
          <path d="M-1 5V-3L-5-10M-1-4 2-10" stroke="#422e32" strokeWidth="1.5" fill="none" />
          <path d="M-15-7-12-4M10-7 13-10" stroke="#f4f4d1" strokeWidth="2" />
        </g>
      </g>
      <g fill="#677234">
        <path d="M100 127Q77 108 94 91L101 87ZM99 122Q79 114 67 128H100M1 117Q11 109 13 96L0 100Z" />
      </g>
      <path d={specks(14, 344, 100, 27, 2)} fill="#fdef91" />
    </>
  )
}
function Evening() {
  return (
    <>
      <defs>
        <Wash id="mf-sea" colors={['#fcc276', '#d27764', '#623c61']} />
      </defs>
      <Light x={66} y={55} r={12} />
      <path d="M-1 35 17 32 44 35 25 36 19 41 0 42ZM89 45 96 41 108 39V44Z" fill="#ed9b8d" />
      <path d="M9 58Q25 49 45 52T94 50Q66 54 32 55Z" fill="#ffd390" />
      <path
        d="M32 39q6-4 10 1 2-4 7-3-5 1-7 6-4-5-10-4ZM61 31q4-4 7-1 1-4 6-4-5 2-6 6-3-3-7-1Z"
        fill="#583d52"
      />
      <path d="M0 72 6 70 12 71 21 67 29 68 39 64 57 68 74 65 84 67 101 57V83H0Z" fill="#935063" />
      <path d="M-1 70 13 62 20 65 23 64 38 70 53 71 78 69 90 62 103 65V87H-2Z" fill="#643e5a" />
      <path d="M0 72H100V128H0Z" fill="url(#mf-sea)" />
      <g className="mf-water" fill="none" stroke="#ffec9e">
        <path strokeWidth="2.5" d="M53 74H78M55 77H72M62 81H76M56 88H70M59 93H79M62 101H74M69 108H80" />
        <path d="M47 76H75M45 78H49M50 83H68M72 85H86M82 80H93M62 90H80M51 94H65M31 84H40M81 98H89M47 100H63M58 108H72M47 111H51" />
      </g>
      <path d="M7 93 38 94 21 96 60 97 45 99 13 98Z" fill="#653454" />
      <g className="mf-boat">
        <path fill="#ffe7ab" d="M13 78 26 81 41 65 46 79 60 77 49 91 24 92Z" />
        <path fill="#cb3923" d="M13 78 32 84 60 77 49 91 24 92Z" />
        <path fill="#ff8e46" d="M13 78 32 84 35 92 24 92Z" />
        <path fill="#ea6337" d="M32 84 41 65 46 80Z" />
        <path fill="none" stroke="#ffe99f" d="M14 79 32 84 58 77" />
      </g>
      <path
        d="M0 102Q11 104 43 106T109 99M-5 113Q31 111 46 114T101 107M34 118Q63 125 97 119"
        fill="none"
        stroke="#ffc484"
        strokeWidth="1.4"
        opacity=".64"
      />
    </>
  )
}

const scenes = [Daybreak, Camera, Kite, NightTrain, Book, Evening]

export default memo(function Negative({ index }: { index: number }) {
  const Scene = scenes[index]
  if (!Scene) return null
  const id = 'mf-sky' + index
  return (
    <svg className="mf-illustration" viewBox="0 0 100 128" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <Wash id={id} colors={skies[index]} />
      </defs>
      <rect width="100" height="128" fill={'url(#' + id + ')'} />
      <Scene />
    </svg>
  )
})
