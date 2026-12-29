import type { Ambience } from '../mix'
import './landscape.css'

function House({ x, y, s = 1, r = false }: { x: number; y: number; s?: number; r?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path fill="#ebbb86" d="M-9 0v-13l6-6 8 6v13Z" />
      <path fill="#faebc4" d="M3-12h17V0H3Z" />
      <path fill={r ? '#365766' : '#b1482d'} d="M-13-12l9-9h17l10 9H2l-6-6-6 6Z" />
      <path fill="#7a4b32" d="M9-21h4v5H9ZM-6-8h4v8h-4Z" />
      <path fill="var(--window)" d="M6-9h4v5H6Zm7 0h4v5h-4ZM-5-14h2v2h-2Z" />
    </g>
  )
}

function Copse({ x, y, h, fill }: { x: number; y: number; h: number; fill: string }) {
  return (
    <g fill={fill}>
      {[0.55, 0.86, 0.64, 1, 0.78, 0.5].map((portion, k) => {
        const a = x + h * k * 0.21
        const b = y - h * portion
        return (
          <path
            key={k}
            d={`M${a} ${b}q-${h * 0.13} ${h * 0.18} -${h * 0.165} ${h * portion}h${h * 0.33}q0 -${h * 0.42} -${h * 0.165} -${h * portion}Z`}
          />
        )
      })}
    </g>
  )
}

function Birds() {
  return (
    <g className="sleeve-birds" stroke="var(--shade)" strokeWidth="1.55" strokeLinecap="round" fill="none">
      <path d="M164 44q5 0 7 4 1-6 5-7m-6-8q4-1 6 2 1-4 5-5m7 20q3 0 5 2 2-4 5-4" />
    </g>
  )
}

export default function Landscape({ mode }: { mode: Ambience }) {
  const sea = mode === 'surf'
  const night = mode === 'night'
  const rain = mode === 'rain'
  const trees = mode === 'leaves'
  return (
    <svg className="deck-land" viewBox="0 0 360 146" key={mode} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="sleeve-sky" x2="0" y2="1">
          <stop stopColor="var(--cloud)" />
          <stop offset="1" stopColor="var(--dawn)" />
        </linearGradient>
        <linearGradient id="sleeve-light">
          <stop stopColor="var(--page)" />
          <stop offset=".33" stopColor="var(--page)" />
          <stop offset=".66" stopColor="var(--page)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g className="sleeve-horizon">
        <rect width="360" height="145" fill="url(#sleeve-sky)" />
        <rect width="360" height="115" fill="url(#sleeve-light)" />
        <circle cx="252" cy="47" r="34" opacity=".16" fill="var(--glow)" />
        {!night && <circle cx="252" cy="47" r="25" fill="var(--glow)" />}
        {night && (
          <>
            <path d="M252 22a25 25 0 1 1-23 36A22 22 0 0 0 252 22" fill="var(--glow)" />
            {Array.from({ length: 25 }, (_, i) => (
              <circle
                className="sleeve-star"
                key={i}
                cx={169 + ((i * 11.5) % 157)}
                cy={13 + Math.sin(i * 37) * 22 + 26}
                r={0.44 + (i % 4) * 0.32}
                style={{ animationDelay: -i * 0.35 + 's' }}
                fill="#ffe5a2"
              />
            ))}
          </>
        )}
        <path
          d="M198 61q18-3 37-2 6-4 13-3 8-5 19 0l21 2 13 3Zm78-38 18-2q10-6 14-4 4-8 19-5l16 8 25 1v2Z"
          fill="var(--mist)"
          opacity=".8"
          className="sleeve-cloud"
        />
        {!rain && !night && <Birds />}
        <path
          d="M2 101Q68 87 113 93T193 84L213 72 231 77 259 66 300 71 352 42 361 38V145H-1Z"
          fill="var(--far)"
        />
        <path
          d="M-6 94Q60 96 84 99T144 103Q191 88 210 90T256 80Q297 73 318 68T365 53V148H-6Z"
          fill="var(--mid)"
        />
        <path d="M133 105q30-18 68-9t85-12l42-7 31 21v48H135Z" fill="var(--field)" />
        <g>
          <Copse x={154} y={105} h={20} fill="var(--low)" />
          <Copse x={177} y={102} h={14} fill="var(--low)" />
          <Copse x={305} y={89} h={36} fill="var(--low)" />
          <Copse x={330} y={92} h={64} fill="var(--deep)" />
          {trees && (
            <>
              <Copse x={186} y={107} h={51} fill="var(--deep)" />
              <Copse x={262} y={94} h={56} fill="var(--low)" />
            </>
          )}
          {!sea && (
            <>
              <House x={230} y={99} s={0.74} />
              <House x={246} y={96} s={0.62} r />
              <House x={295} y={89} s={1.35} />
              <path
                d="M308 60q-5-7-1-11t-7-10"
                stroke="var(--mist)"
                opacity=".78"
                strokeWidth="2"
                fill="none"
                strokeLinecap="round"
              />
            </>
          )}
        </g>
        {sea && (
          <>
            <path d="M284 90l4-34h9l4 34Z" fill="#fff1ca" />
            <path d="M286 72l1-6h11l1 6ZM288 56h10v6h-10Z" fill="#cc5931" />
            <path d="M285 55h15l-8-7Z" fill="#1a4b5b" />
            <path d="M0 90h360v60H0Z" fill="#499ba6" />
            <path
              d="M225 96h40m-31 6h30m-51 2h30m-17 8h25m-40 5h35m-73 8h44"
              strokeWidth="2.4"
              stroke="#fee8a7"
              strokeLinecap="round"
              className="sleeve-tide"
            />
            <g className="sleeve-boat">
              <path d="m193 108 12-17v17Z" fill="#fff2cf" />
              <path d="M205 108V89m-13 22h22l-5 4h-13Z" fill="#8b3424" stroke="#8b3424" />
            </g>
            <path d="m276 90 37-9 47 4v29l-31-21Z" fill="#1d5958" />
          </>
        )}
        <path d="M-1 92Q32 84 95 109T270 111Q301 96 361 79V146H-1Z" fill="var(--low)" />
        <path d="M-1 105Q36 97 106 121T259 120Q306 111 361 90V147H-1Z" fill="var(--deep)" />
        {mode === 'room' && (
          <g transform="translate(0 4)">
            <path d="M0 117H360" stroke="#edc374" strokeWidth="1.35" />
            <g className="sleeve-train" transform="translate(59)">
              {[0, 1, 2].map((n) => (
                <g key={n} transform={`translate(${n * 32} 103)`}>
                  <rect width="30" height="13" rx="2" fill="#d65e3c" />
                  <path d="M0 3h30v6H0Z" fill="#ffe2aa" />
                  {[0, 1, 2, 3, 4].map((w) => (
                    <rect x={3 + w * 5} y={4} width="3.4" height="4" rx=".4" fill="#344b47" key={w} />
                  ))}
                </g>
              ))}
              <path d="M94 104h4v12h-5V103Z" fill="#91371f" />
              <circle cx="97" cy="111" r="1.8" fill="#ffea9f" />
            </g>
          </g>
        )}
        <Copse x={-13} y={136} h={53} fill="var(--pine)" />
        <Copse x={37} y={141} h={35} fill="var(--pine)" />
        <Copse x={289} y={140} h={38} fill="var(--pine)" />
        <Copse x={330} y={135} h={50} fill="var(--pine)" />
        <path d="M0 114Q66 132 144 132T360 113V147H0Z" fill="var(--pine)" />
        {Array.from({ length: 39 }, (_, i) => (
          <path
            d={`M${i * 9.44} ${139 - Math.cos(i / 6.35) * 7.1}l1.5 -2 2 2`}
            key={i}
            stroke="var(--glow)"
            strokeLinecap="round"
            strokeWidth="1.5"
            fill="none"
            opacity={i % 2 ? 0.78 : 0.5}
          />
        ))}
        {rain && (
          <g className="sleeve-rain">
            {Array.from({ length: 76 }, (_, i) => (
              <path
                d={`M${(i * 33) % 410} ${((i * 61) % 180) - 32}l-3 9`}
                key={i}
                stroke="#eef5ed"
                strokeWidth="1.2"
                opacity=".6"
              />
            ))}
          </g>
        )}
      </g>
    </svg>
  )
}
