import { memo } from 'react'

// A pressed dandelion at the edge of the page. Repeat a single tuft
// at different angles to build the whole seed head.
export const SummerSeeds = memo(function SummerSeeds({ trip }: { trip: number }) {
  return (
    <svg
      className="summer-seeds"
      viewBox="0 0 176 244"
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <linearGradient id="summer-blade" gradientTransform="rotate(67 .5 .5)">
          <stop stopColor="#bec381" />
          <stop offset="1" stopColor="#687e46" />
        </linearGradient>
        <radialGradient id="summer-halo">
          <stop stopColor="#ae8641" stopOpacity=".46" />
          <stop offset=".45" stopColor="#fff5cb" stopOpacity=".84" />
          <stop offset=".8" stopColor="#fffef4" stopOpacity=".9" />
          <stop offset="1" stopColor="#f7d394" stopOpacity="0" />
        </radialGradient>
        <g id="summer-pappus" stroke="currentColor">
          <path d="M0 0Q-2-18 0-42M-.2-37Q-5-40-6-44M0-37Q4-39 5-44M0-37Q3-41 2-46M0-37Q-2-40-3-46" />
          <path d="M.5-3Q-2-3-1-12Q1-11 .5-3" stroke="#98713f" strokeWidth="1.2" opacity=".83" />
        </g>
        <path id="summer-petal" d="M0 0Q-7-21-3-25L-1-23 0-27 2-24 4-26Q6-12 0 0Z" />
      </defs>
      <g className="garden-stems">
        <path d="M140 242Q69 187 50 57M151 242 Q89 177 116 113" stroke="#8c9553" strokeWidth="3.6" />
        <path d="M138 242Q68 187 49 57M150 242 Q88 177 115 113" stroke="#ffdb8c" strokeWidth="1" />
        <path
          fill="url(#summer-blade)"
          d="M143 242C108 207 67 205 39 194L55 191Q37 185 21 167L36 170Q27 156 5 143Q38 141 59 160L56 147Q79 162 85 181L84 159Q107 182 115 203L113 191Q127 198 143 242Z"
        />
        <path d="M139 240Q82 181 24 153" stroke="#eef0c1" opacity=".85" strokeWidth="1.6" />
        <path
          fill="url(#summer-blade)"
          d="M134 213Q118 177 141 142L142 149Q153 125 169 119L165 139 172 135Q169 155 151 173L158 170Q156 181 134 213Z"
        />
        <path d="M134 213Q134 178 162 132" stroke="#f3ebbd" />
        <g transform="translate(116 111) rotate(18)">
          <path fill="#828e42" d="M-24 1Q2 9 24 0L5 14-4 16Z" />
          <g transform="scale(1 .79)">
            {Array.from({ length: 26 }, (_, i) => (
              <use
                key={i}
                href="#summer-petal"
                transform={'rotate(' + i * 137.5 + ') scale(' + (1 - i * 0.018) + ')'}
                fill={['#eca329', '#ffce4e', '#f7b32c', '#ffda6d'][i % 4]}
              />
            ))}
            <circle r="8" fill="#ed8e1a" />
            <path d="M-6 0Q-1-5 5-3M-3 2L0 1M3 4L5 1" stroke="#ffdc55" strokeWidth="3" />
          </g>
        </g>
        <g transform="translate(49 57)">
          <circle r="49" fill="url(#summer-halo)" />
          <circle r="10" fill="#9e6f31" />
          {Array.from({ length: 56 }, (_, i) => (
            <use
              key={i}
              href="#summer-pappus"
              transform={'rotate(' + i * 137.5 + ') scale(' + (1.03 - (i % 5) * 0.058) + ')'}
              color={['#ffeabd', '#fffcf5', '#c39c59'][i % 3]}
              opacity={i % 3 === 2 ? 0.58 : 0.97}
            />
          ))}
          <circle r="5" fill="#f4de97" />
        </g>
      </g>
      {trip > 0 && (
        <g key={trip} className="flying-seeds" transform="translate(57 42)" color="#ad7b38" strokeWidth="1.4">
          <use href="#summer-pappus" />
          <use href="#summer-pappus" />
          <use href="#summer-pappus" />
        </g>
      )}
    </svg>
  )
})
