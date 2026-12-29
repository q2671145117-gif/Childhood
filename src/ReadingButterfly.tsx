import { memo, useId } from 'react'

// The little blue visitor from 停在指尖的夏天. The wings share a pattern,
// but hinge independently about the thorax while the feet stay on the flower.
export const ReadingButterfly = memo(function ReadingButterfly() {
  const id = useId()
  return (
    <span className="reading-butterfly" aria-hidden>
      <svg viewBox="0 0 120 100" width="72" height="60" fill="none">
        <defs>
          <radialGradient id={id} cx=".42" cy=".45" r=".58">
            <stop stopColor="#bff5ec" />
            <stop offset=".5" stopColor="#57c9dc" />
            <stop offset=".82" stopColor="#3387bb" />
            <stop offset="1" stopColor="#325471" />
          </radialGradient>
          <g id={id + 'w'}>
            <path
              fill="#4d392e"
              d="M84 76Q89 32 51 10C24-6 39 17 34 23Q38 28 31 33Q34 38 28 43L31 50Q21 49 16 57Q16 62 11 64L10 72L1 79L12 78Q18 106 84 76"
            />
            <path
              fill={'url(#' + id + ')'}
              d="M83 76Q85 37 51 21L50 26L44 25L45 32L40 34L43 41L36 43L39 49L32 53L30 58L25 61L26 66L22 70L25 75L23 79Q37 92 83 76"
            />
            <path
              stroke="#4f384a"
              strokeWidth="1.2"
              opacity=".72"
              d="M23 79Q39 71 83 76Q38 71 25 61M32 51Q52 56 83 76Q65 58 36 43M44 25Q64 45 83 76Q79 51 50 17M83 76L46 38"
            />
            <path
              d="M40 12L48 17M40 21L42 23M36 30L37 32M34 39L35 41M18 61L22 58M15 69L17 68M16 76L18 76M19 81L21 82"
              stroke="#ffe8ad"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
          </g>
        </defs>
        <use className="far-wing" href={'#' + id + 'w'} />
        <use className="near-wing" href={'#' + id + 'w'} />
        <path d="M46 92Q59 83 76 75Q92 65 95 71Q94 78 77 81Q61 92 46 92" fill="#3f3327" />
        <path
          d="M90 72Q103 59 117 61M92 71Q100 59 110 50M77 78L68 91M79 78L87 82L86 94M90 74L100 80L102 86"
          stroke="#4f3b24"
          strokeWidth="1.5"
        />
      </svg>
    </span>
  )
})
