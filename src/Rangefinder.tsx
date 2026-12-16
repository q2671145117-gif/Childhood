import { memo } from 'react'

// A pocket camera drawn from the front. The reflection in the front glass
// is a print from this teacher's public exhibition, when one is available.
export const Rangefinder = memo(function Rangefinder({ reflection }: { reflection?: string }) {
  return (
    <svg className="rangefinder" viewBox="0 0 376 231" aria-hidden>
      <defs>
        <linearGradient id="brushed">
          <stop stopColor="#5b5a50" />
          <stop offset=".026" stopColor="#efeddf" />
          <stop offset=".061" stopColor="#aeaa9f" />
          <stop offset=".096" stopColor="#faf9ef" />
          <stop offset=".36" stopColor="#d6d6cb" />
          <stop offset=".65" stopColor="#fafaf4" />
          <stop offset=".89" stopColor="#c0c2ba" />
          <stop offset=".95" stopColor="#eee8de" />
          <stop offset=".974" stopColor="#c0bcad" />
          <stop offset="1" stopColor="#686356" />
        </linearGradient>
        <linearGradient id="satin-chrome" x2=".3" y2="1">
          <stop stopColor="#fcfcf4" />
          <stop offset=".21" stopColor="#9d9b90" />
          <stop offset=".3" stopColor="#f4f4e8" />
          <stop offset=".62" stopColor="#bbbcb4" />
          <stop offset=".89" stopColor="#7f7767" />
          <stop offset="1" stopColor="#d4c9af" />
        </linearGradient>
        <linearGradient id="leather" x2=".93" y2=".2">
          <stop stopColor="#272523" />
          <stop offset=".04" stopColor="#454746" />
          <stop offset=".12" stopColor="#282a27" />
          <stop offset=".59" stopColor="#141715" />
          <stop offset=".9" stopColor="#333530" />
          <stop offset=".984" stopColor="#181916" />
        </linearGradient>
        <pattern id="leather-grain" patternUnits="userSpaceOnUse" width="11" height="9">
          <path
            fill="none"
            stroke="#ebddc4"
            strokeWidth=".74"
            opacity=".34"
            d="m1 3 2-2 3 1m2 5 1-1 2 1M3 9l-1-2 3-2 2-3 2 1M7 1l2-1"
          />
          <path fill="none" stroke="#040703" opacity=".57" d="m2 4 1 1 2-1m3-2 2 2" />
        </pattern>
        <pattern id="serrations" patternUnits="userSpaceOnUse" width="3.5" height="6">
          <path fill="none" stroke="#2f3029" strokeWidth="1.2" opacity=".89" d="M1 0v7" />
          <path fill="none" stroke="#fffaef" strokeWidth=".84" d="M2.5 0v7" />
        </pattern>
        <linearGradient id="charcoal" x2=".5" y2="1">
          <stop stopColor="#111514" />
          <stop offset=".35" stopColor="#4a4b43" />
          <stop offset=".6" stopColor="#0e1110" />
          <stop offset=".98" stopColor="#262721" />
        </linearGradient>
        <radialGradient id="lens-glass" cx=".41" cy=".31" r=".77">
          <stop stopColor="#aba59b" />
          <stop offset=".27" stopColor="#565758" />
          <stop offset=".61" stopColor="#222b2b" />
          <stop offset=".78" stopColor="#122e33" />
          <stop offset=".93" stopColor="#505443" />
          <stop offset="1" stopColor="#0c1510" />
        </radialGradient>
        <radialGradient id="front-coating" cx=".77" cy="1" r="1">
          <stop stopColor="#fdf6ae" stopOpacity=".56" />
          <stop offset=".29" stopColor="#84c3bb" stopOpacity=".21" />
          <stop offset=".48" stopColor="#2598a3" stopOpacity=".05" />
          <stop offset=".76" stopColor="#233138" stopOpacity="0" />
          <stop offset="1" stopColor="#adbfcb" stopOpacity=".27" />
        </radialGradient>
        <g id="chrome-screw">
          <circle r="4" fill="#f4f4eb" />
          <circle cy="-1" r="3.8" fill="#78776e" />
          <circle cy="-.4" r="3" fill="#bbbcb5" />
          <path stroke="#33322c" d="M-2 -2l4 3" />
        </g>
        <clipPath id="iris-glass">
          <circle r="42" />
        </clipPath>
        <path id="front-ring" d="M-64 0a64 64 0 0 1 128 0" />
        <path id="under-ring" d="M-70 0a70 70 0 0 0 140 0" />
      </defs>
      {/* strap lugs, advance lever, shutter release, knurled dials */}
      <path
        d="M39 82H12Q2 83 7 98H40M332 83H365Q375 84 369 100H335"
        stroke="#454239"
        fill="none"
        strokeWidth="7"
      />
      <path
        d="M39 80H12Q2 81 7 96H40M332 81H365Q375 82 369 98H335"
        stroke="url(#brushed)"
        fill="none"
        strokeWidth="4"
      />
      <path d="M25 27L12 20L12 15H64V29" fill="url(#satin-chrome)" stroke="#53574f" />
      <rect x="91" y="12" width="32" height="12" rx="2" fill="url(#brushed)" stroke="#827c6c" />
      <rect x="97" y="7" width="20" height="8" rx="3" fill="#a84a24" stroke="#69371e" />
      <path d="M99 8h14" stroke="#f7ab5d" />
      <rect x="159" y="15" width="69" height="14" rx="3" fill="url(#brushed)" stroke="#666458" />
      {[35, 284].map((x, i) => (
        <g key={x} transform={'translate(' + x + ' ' + (i ? 8 : 10) + ')'}>
          <rect width="48" height="20" rx="4" fill="url(#brushed)" stroke="#3c3b33" />
          <rect y="1" width="48" height="15" rx="3" fill="url(#serrations)" />
          <path d="M2 3H46" stroke="#fff" opacity=".7" />
        </g>
      ))}
      {/* brushed metal shell, leather grip and viewfinder windows */}
      <rect x="17" y="24" width="342" height="189" rx="15" fill="#403f36" stroke="#645d54" strokeWidth="2" />
      <rect
        x="17"
        y="21"
        width="342"
        height="187"
        rx="15"
        fill="url(#brushed)"
        stroke="#817e75"
        strokeWidth="1.8"
      />
      <path
        d="M21 38Q21 24 35 24H339Q356 24 355 38"
        fill="none"
        stroke="#fff"
        strokeWidth="3"
        opacity=".84"
      />
      <rect
        x="17"
        y="77"
        width="342"
        height="119"
        rx="3"
        fill="url(#leather)"
        stroke="#191a17"
        strokeWidth="1.9"
      />
      <rect x="21" y="81" width="332" height="110" rx="1" fill="url(#leather-grain)" opacity=".72" />
      <path d="M18 78H358M18 195H358" stroke="#fff6e2" opacity=".48" />
      <path d="M18 73H358M18 199H358" stroke="#676960" strokeWidth=".7" />
      <path d="M41 90V181M45 90V181" stroke="#b3b0a1" strokeWidth=".6" opacity=".43" />
      <use href="#chrome-screw" x="32" y="66" />
      <use href="#chrome-screw" x="344" y="66" />
      <use href="#chrome-screw" x="333" y="202" />
      <use href="#chrome-screw" x="41" y="202" />
      <path d="M340 82V192M32 83V191" stroke="#080b0a" strokeWidth="1.9" />
      <g transform="translate(49 39)">
        <rect x="-2" y="-2" width="51" height="29" fill="#555650" rx="2" />
        <rect width="48" height="24" fill="#161b1b" rx="2" />
        <rect x="5" y="3" width="39" height="16" fill="url(#lens-glass)" rx="2" />
        <path d="M6 4H41L17 9H6Z" fill="#d0e7fd" opacity=".49" />
      </g>
      <rect x="107" y="48" width="8" height="10" rx="1" fill="#232823" />
      <rect x="254" y="38" width="76" height="28" rx="3" fill="#1c201e" />
      <rect x="256" y="40" width="32" height="24" rx="2" fill="#e8e5ce" />
      {Array.from({ length: 8 }, (_, i) => (
        <path d={'M' + (258 + 4 * i) + ' 40v24'} key={i} stroke="#7b7b73" strokeWidth="1.8" />
      ))}
      <rect x="294" y="41" width="32" height="21" rx="1.5" fill="url(#lens-glass)" />
      <path d="M295 42H325L308 53H295Z" fill="#e8f2f1" opacity=".35" />
      <text
        x="186"
        y="46"
        fill="#2f302a"
        fontFamily="var(--hand)"
        fontSize="21"
        fontWeight="600"
        textAnchor="middle"
      >
        Childhood
      </text>
      <g transform="translate(307 114)">
        <circle r="10" fill="url(#satin-chrome)" />
        <circle r="7" fill="#784223" />
        <circle cy="-1.6" r="6.5" fill="#de8b38" />
        <path d="M-3-5Q0-9 3-5" stroke="#ffeebf" fill="none" />
      </g>
      {/* glass elements, aperture leaves and focus ring */}
      <g transform="translate(187 137)">
        <ellipse cy="5" rx="92" ry="88" fill="#080909" opacity=".58" />
        <circle r="89" fill="url(#satin-chrome)" stroke="#2f2f2b" strokeWidth="2" />
        <circle r="84" fill="#282824" stroke="#746f65" strokeWidth="2" />
        <g className="engraved-ring">
          <circle r="82" stroke="url(#brushed)" fill="none" strokeWidth="5" strokeDasharray="1.8 1.8" />
          <circle r="78.5" stroke="#e3decf" strokeWidth="1.4" fill="#23241f" />
          <circle r="74.5" stroke="#5a5a4b" strokeWidth="2" fill="url(#charcoal)" />
          <circle r="60.5" stroke="#85847a" strokeWidth=".85" fill="#1b1e1b" />
          <g fontFamily="Arial" fontSize="8.1" fontWeight="500" letterSpacing="1.36" fill="#fcfbec">
            <text textAnchor="middle">
              <textPath href="#front-ring" startOffset="50%">
                CHILDHOOD IN LIGHT
              </textPath>
            </text>
            <text textAnchor="middle">
              <textPath href="#under-ring" startOffset="50%">
                1 : 2.0　　f = 35 mm
              </textPath>
            </text>
          </g>
          <circle r="2.4" cx="-67" fill="#ed9f4f" />
          <circle r="2.4" cx="67" fill="#ed9f4f" />
        </g>
        <circle r="57" fill="#242823" stroke="#5a5e54" strokeWidth="1.6" />
        <circle r="53" fill="#070c0c" stroke="#969889" strokeWidth=".65" />
        <circle r="46.5" fill="url(#lens-glass)" stroke="#141a18" strokeWidth="4" />
        <g className="lens-blades">
          {Array.from({ length: 8 }, (_, i) => (
            <path
              key={i}
              d="M-42 0Q-43-21-23-35L2-15Q-10-15-13-4L-12 7Z"
              transform={'rotate(' + 45 * i + ')'}
              stroke="#aaa898"
              fill="#2c3837"
              strokeWidth=".65"
              opacity=".68"
            />
          ))}
        </g>
        <circle r="21" fill="#090e0d" stroke="#949a86" strokeWidth=".6" />
        {reflection && (
          <image
            className="lens-ray"
            href={reflection}
            x="-43"
            y="-43"
            width="86"
            height="86"
            preserveAspectRatio="xMidYMid slice"
            clipPath="url(#iris-glass)"
          />
        )}
        <circle r="45" fill="url(#front-coating)" />
        <g className="refraction" fill="#fffef4">
          <path d="M-41-5Q-37-37-8-40Q-28-30-30-2Z" opacity=".59" />
          <ellipse cx="-17" cy="-19" rx="6" ry="5" opacity=".66" />
          <circle cx="-8" cy="-13" r="2" />
          <path d="M22 37Q36 31 40 15Q38 34 22 37" opacity=".53" />
        </g>
      </g>
    </svg>
  )
})
