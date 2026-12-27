import { memo } from 'react'

// A tabletop 35 mm slide projector. The reel is drawn in its own circular
// plane and then foreshortened, so the teeth travel on an ellipse.
export const Lantern = memo(function Lantern({ turn }: { turn: number }) {
  return (
    <svg className="slide-lamp" viewBox="0 0 426 255" fill="none" aria-hidden>
      <defs>
        <linearGradient id="lamp-body" x2="0.1" y2="1">
          <stop stopColor="#91b3a5" />
          <stop offset=".15" stopColor="#527a73" />
          <stop offset=".87" stopColor="#2c4949" />
          <stop offset="1" stopColor="#152325" />
        </linearGradient>
        <linearGradient id="lamp-end">
          <stop stopColor="#d3bd86" />
          <stop offset=".09" stopColor="#659187" />
          <stop offset=".74" stopColor="#294344" />
          <stop offset="1" stopColor="#0d1a1a" />
        </linearGradient>
        <linearGradient id="lamp-top" x1=".3" y1="0" x2=".65" y2=".8">
          <stop stopColor="#fff7d6" />
          <stop offset=".45" stopColor="#c1b68d" />
          <stop offset="1" stopColor="#776b56" />
        </linearGradient>
        <linearGradient id="lamp-edge">
          <stop stopColor="#ffe3a5" />
          <stop offset=".09" stopColor="#fffce1" />
          <stop offset=".28" stopColor="#938366" />
          <stop offset=".67" stopColor="#d7c19c" />
          <stop offset=".95" stopColor="#988970" />
          <stop offset="1" stopColor="#382f27" />
        </linearGradient>
        <linearGradient id="lamp-barrel" x2="0" y2="1">
          <stop stopColor="#332c27" />
          <stop offset=".05" stopColor="#817969" />
          <stop offset=".17" stopColor="#2d2c28" />
          <stop offset=".4" stopColor="#181715" />
          <stop offset=".75" stopColor="#1f1b17" />
          <stop offset=".87" stopColor="#070605" />
          <stop offset="1" stopColor="#372a1b" />
        </linearGradient>
        <linearGradient id="lamp-glass" x2=".15" y2="1">
          <stop stopColor="#cab784" />
          <stop offset=".16" stopColor="#fff6cc" />
          <stop offset=".31" stopColor="#8b7d63" />
          <stop offset=".66" stopColor="#483d32" />
          <stop offset=".91" stopColor="#17130f" />
          <stop offset="1" stopColor="#ae8a53" />
        </linearGradient>
        <linearGradient id="lamp-rim">
          <stop stopColor="#b9a077" />
          <stop offset=".06" stopColor="#514634" />
          <stop offset=".19" stopColor="#222321" />
          <stop offset=".29" stopColor="#434644" />
          <stop offset=".39" stopColor="#262a27" />
          <stop offset=".73" stopColor="#222220" />
          <stop offset="1" stopColor="#0b0c0b" />
        </linearGradient>
        <radialGradient id="lamp-lens">
          <stop stopColor="#fffefa" />
          <stop offset=".55" stopColor="#fff9d9" />
          <stop offset=".76" stopColor="#ffe199" />
          <stop offset=".94" stopColor="#c27b38" />
          <stop offset="1" stopColor="#332316" />
        </radialGradient>
        <radialGradient id="lamp-flare">
          <stop stopColor="#fffde4" />
          <stop offset=".3" stopColor="#ffebad" stopOpacity=".72" />
          <stop offset=".6" stopColor="#ffc168" stopOpacity=".29" />
          <stop offset="1" stopColor="#f9b576" stopOpacity="0" />
        </radialGradient>
        <pattern id="lamp-ridges" width="5" height="1" patternUnits="userSpaceOnUse">
          <path d="M0 0H2" stroke="black" strokeOpacity=".63" strokeWidth="3" />
          <path d="M3 0H4" stroke="#fff3d0" strokeOpacity=".2" strokeWidth="3" />
        </pattern>
      </defs>
      <path d="M386 180C414 190 398 215 426 221" stroke="#171513" strokeWidth="6" />
      <path d="M386 179C414 189 398 214 426 220" stroke="#534439" strokeWidth="1.1" />
      <g fill="#161615">
        <rect x="116" y="216" width="36" height="24" rx="6" />
        <rect x="318" y="212" width="38" height="26" rx="6" />
        <rect x="373" y="201" width="21" height="19" rx="4" />
      </g>
      <path
        d="M93 95L149 66L393 74Q406 75 406 85V195Q405 204 397 208L358 226L103 229Q88 228 88 216V108Z"
        fill="url(#lamp-end)"
        stroke="#191816"
        strokeWidth="2"
      />
      <path d="M92 105L148 70L396 73L351 107Z" fill="url(#lamp-top)" />
      <path
        d="M88 113Q88 102 104 101L352 104Q363 104 363 115V214Q363 222 353 226L101 230Q88 229 88 215Z"
        fill="url(#lamp-body)"
      />
      <path d="M90 169L363 169L405 146M91 207L364 207L405 184" stroke="#18261e" strokeOpacity=".52" />
      <path d="M90 170L363 170L405 147M91 208L364 208L405 185" stroke="#ffeecc" strokeOpacity=".25" />
      <path
        d="M88 129V108Q88 97 98 93L138 65Q143 62 154 62L396 68Q405 68 405 77V98L363 131Z"
        fill="url(#lamp-edge)"
      />
      <path
        d="M89 104Q90 99 98 93L138 65Q143 62 154 62L396 68Q405 68 405 77L361 105Z"
        fill="url(#lamp-top)"
      />
      <path d="M90 104L361 106L405 76" stroke="#fffad8" strokeWidth="1.7" strokeOpacity=".72" />
      <path d="M361 106V130L405 98V76Z" fill="#1b1b18" opacity=".56" />
      <path d="M103 117H344" stroke="#191b16" strokeWidth="4" strokeLinecap="round" />
      <path d="M104 120H338" stroke="#fff8d2" strokeOpacity=".7" />
      <g className="slide-gate" key={turn}>
        <rect x="186" y="111" width="30" height="12" rx="3" fill="#a54824" stroke="#302319" />
        <rect x="187" y="112" width="28" height="5" rx="1" fill="#d67943" />
        <path d="M197 113v7m4-7v7m4-7v7" stroke="#853f26" />
      </g>
      <g transform="matrix(1 -.012 0 1 254 144)">
        {Array.from({ length: 16 }, (_, i) => (
          <g key={i} transform={'translate(' + i * 6 + ' 0)'}>
            <rect x=".5" y="1" width="3.2" height="54" rx="1.5" fill="#739084" />
            <rect width="3.2" height="54" rx="1.5" fill="#101c1c" />
            <path d="M.7 3V30" stroke="#ebc282" opacity={i % 3 === 0 ? 0.28 : 0.11} />
          </g>
        ))}
      </g>
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={'M373 ' + (145 + i * 9) + 'l23 -15'}
          stroke="#091414"
          strokeWidth="4"
          strokeLinecap="round"
        />
      ))}
      <path d="M237 132V223" stroke="#2a413d" strokeWidth="1.4" />
      <rect x="159" y="138" width="64" height="23" fill="#d6b578" rx="1.8" stroke="#40352c" />
      <text
        x="191"
        y="155"
        fontSize="18"
        textAnchor="middle"
        fontFamily="Caveat Variable, cursive"
        fontWeight="600"
        fill="#373327"
      >
        Light
      </text>
      <circle cx="210" cy="188" r="8" fill="#202521" stroke="#7d9386" strokeWidth="2" />
      <circle className="pilot" cx="210" cy="188" r="5" fill="#ff7332" />
      <g transform="rotate(2 73 162)">
        <ellipse cx="128" cy="170" rx="35" ry="44" fill="url(#lamp-edge)" />
        <ellipse cx="125" cy="170" rx="33" ry="42" fill="#29261d" />
        <path d="M120 132L53 132V208L120 208C148 208 148 132 120 132" fill="url(#lamp-barrel)" />
        {[113, 96, 88, 80, 72, 64, 56].map((x, i) => (
          <ellipse
            key={x}
            cx={x}
            cy="170"
            rx="19"
            ry="38"
            fill="url(#lamp-barrel)"
            stroke={i === 0 ? 'url(#lamp-glass)' : '#11110f'}
            strokeWidth={i === 0 ? 7 : 4}
          />
        ))}
        <path d="M48 132H65A22 38 0 0 1 65 208H48Z" fill="url(#lamp-glass)" />
        <ellipse cx="49" cy="170" rx="25.5" ry="38" fill="#161718" stroke="#f1d7a5" strokeWidth="3" />
        <ellipse cx="47" cy="170" rx="22.5" ry="34.5" fill="#473728" />
        <ellipse cx="45" cy="170" rx="20.5" ry="32" fill="url(#lamp-lens)" />
      </g>
      <g transform="translate(248 43)">
        <path d="M-133 24V39A133 24 0 0 0 133 39V24Z" fill="url(#lamp-rim)" />
        <path d="M-141 0V31A141 28 0 0 0 141 31V0Z" fill="url(#lamp-rim)" />
        <path d="M-141 0V25A141 28 0 0 0 141 25V0Z" fill="url(#lamp-ridges)" />
        <ellipse rx="141" ry="30" fill="#191916" stroke="#c7b591" />
        <g transform="scale(1 .21)">
          <g className="lamp-reel" style={{ transform: 'rotate(' + turn * 6 + 'deg)' }}>
            {Array.from({ length: 60 }, (_, i) => (
              <path
                key={i}
                d="M0 -78V-137"
                stroke={i % 4 === 0 ? '#f6dcaa' : '#b2a48f'}
                strokeWidth={i % 4 === 0 ? 5 : 3}
                transform={'rotate(' + 6 * i + ')'}
              />
            ))}
          </g>
        </g>
        <ellipse rx="73" ry="16" fill="url(#lamp-rim)" stroke="#6b5e4c" />
        <ellipse rx="43" ry="9.5" fill="#1c1c1b" stroke="#a99475" />
        <path d="M-29 -6V-15H29V-6A29 6 0 0 1 -29 -6" fill="url(#lamp-edge)" />
        <ellipse cy="-15" rx="29" ry="6" fill="url(#lamp-top)" />
      </g>
      <ellipse className="lamp-halo" cx="43" cy="168" rx="104" ry="99" fill="url(#lamp-flare)" />
    </svg>
  )
})
