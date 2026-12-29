import { memo } from 'react'
import './record.css'

function Label() {
  return (
    <svg className="deck-disc-label" viewBox="0 0 116 116">
      <defs>
        <path id="deck-inscription" d="M10 58 A48 48 0 0 1 106 58" fill="none" />
        <clipPath id="deck-circle">
          <circle cx="58" cy="58" r="57" />
        </clipPath>
      </defs>
      <g clipPath="url(#deck-circle)">
        <rect x="0" y="0" width="116" height="116" fill="#f7dea9" />
        <circle cx="60" cy="49" r="22" fill="var(--record-sun)" />
        <path d="M0 72 13 66 28 66 49 61 64 64 86 57 103 48 116 52V116H0Z" fill="#d4ad6f" />
        <path d="M0 63 25 70 42 67 57 71 88 65 105 57 116 61V118H0Z" fill="var(--record-hills)" />
        <path d="M0 69 Q32 76 55 73T116 71 V118H0Z" fill="var(--record-sea)" />
        <path
          d="M16 78h50M59 81h21m-38 4h27m10-5h21M43 89h15m5-1h17m-43 5h13m-19-9h4"
          stroke="#fbdeaa"
          strokeWidth="1.25"
          strokeLinecap="round"
          fill="none"
        />
        <path d="M38 44 83 26 59 50 53 44Z" fill="#fffef3" />
        <path d="m53 44 30-18-38 18 3 9 5-9" fill="#22534f" />
        <path d="M48 53 51 43 56 47Z" fill="#6c8d87" />
        <path d="M11 58 Q31 38 30 50T44 46" fill="none" stroke="#8a5627" strokeDasharray="2.5 2.8" />
        <text fontFamily="Arial,sans-serif" fontWeight="700" fontSize="6" letterSpacing="2.2" fill="#533b20">
          <textPath href="#deck-inscription" startOffset="50%" textAnchor="middle">
            CHILDHOOD IN LIGHT
          </textPath>
        </text>
        <text
          x="58"
          y="103"
          textAnchor="middle"
          fontFamily="var(--serif)"
          fill="#ffe8bb"
          fontSize="7.8"
          letterSpacing="2"
        >
          明天见
        </text>
        <circle cx="58" cy="58" r="55" fill="none" stroke="#835925" strokeOpacity=".5" />
      </g>
    </svg>
  )
}

function Arm() {
  return (
    <svg viewBox="0 0 372 312" className="deck-arm" aria-hidden="true">
      <defs>
        <linearGradient id="deck-gold" x2=".96" y2=".4">
          <stop stopColor="#9e7041" />
          <stop offset=".22" stopColor="#eed39a" />
          <stop offset=".34" stopColor="#fff4cd" />
          <stop offset=".56" stopColor="#c5985c" />
          <stop offset=".9" stopColor="#815234" />
          <stop offset="1" stopColor="#f7c989" />
        </linearGradient>
        <linearGradient id="deck-rod" x1="329" x2="339" y1="0" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#956546" />
          <stop offset=".3" stopColor="#f7ce88" />
          <stop offset=".48" stopColor="#fff9d7" />
          <stop offset=".77" stopColor="#c5a16b" />
          <stop offset="1" stopColor="#633e23" />
        </linearGradient>
        <radialGradient id="deck-brass" cx=".34" cy=".28" r=".72">
          <stop stopColor="#ffe5a9" />
          <stop offset=".6" stopColor="#d2a466" />
          <stop offset=".95" stopColor="#a5763c" />
          <stop offset="1" stopColor="#91633a" />
        </radialGradient>
      </defs>
      <g stroke="#081c19" strokeWidth="1.2">
        <circle cx="334" cy="68" r="28" fill="#0f1b19" />
        <circle cx="334" cy="67" r="25" fill="url(#deck-gold)" />
        <circle cx="334" cy="67" r="21" fill="#192521" />
        <rect x="319" y="183" width="30" height="12" rx="2" fill="#101916" stroke="#ae8851" />
      </g>
      <g className="deck-needle">
        <path d="M334 13 V194 Q334 206 329 215 L311 246" fill="none" stroke="#090e0dd9" strokeWidth="12.5" />
        <path
          d="M334 13 V194 Q334 206 329 215 L311 246"
          fill="none"
          stroke="url(#deck-rod)"
          strokeWidth="9"
        />
        <path d="M332 48 V194 Q332 206 327 215 L310 245" fill="none" stroke="#ffeebd" strokeWidth="1.4" />
        <rect x="318" y="14" width="32" height="23" rx="3.5" fill="url(#deck-gold)" stroke="#151916" />
        <path d="M318 19h32m-32 4h32m-32 4h32m-32 4h32" stroke="#603716" opacity=".48" />
        <circle cx="334" cy="67" r="15.5" fill="url(#deck-brass)" stroke="#ffe5b0" />
        <circle cx="334" cy="67" r="10" fill="none" stroke="#ae8147" />
        <circle cx="334" cy="67" r="5" fill="#192625" strokeWidth=".7" stroke="#925723" />
        <path d="M331 67h6" stroke="#b19266" strokeWidth="1.5" />
        <g transform="translate(319,232) rotate(30)">
          <rect x="-7" y="-6" width="14" height="13" rx="2" fill="url(#deck-gold)" stroke="#684b2e" />
          <path d="M9 14 Q26 14 28 4" fill="none" stroke="url(#deck-gold)" strokeWidth="4" />
          <rect x="-10" y="4" width="20" height="36" rx="3.5" fill="#a16632" stroke="#281b0f" />
          <rect x="-11" y="3" width="20" height="32" rx="3" fill="#f0d6a0" />
          <path d="M-7 7h12m-12 4h12m-12 4h12m-12 4h12" stroke="#bb9564" strokeWidth="1.1" />
          <circle cx="-1" cy="27" r="3.6" fill="#ac4b28" />
        </g>
      </g>
    </svg>
  )
}

export default memo(function Record({
  title,
  onClick,
  playing,
}: {
  title: string
  onClick: () => void
  playing: boolean
}) {
  return (
    <div className="deck-platter">
      <button type="button" aria-label={title} className="deck-disc" onClick={onClick} aria-pressed={playing}>
        <span className="deck-disc-inner" aria-hidden>
          <span className="deck-grooves" />
          <span className="deck-vinyl">
            <Label />
          </span>
          <span className="deck-spindle" />
        </span>
      </button>
      <Arm />
      <i className="deck-beacon" aria-hidden />
    </div>
  )
})
